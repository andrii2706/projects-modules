import { createHash } from 'node:crypto';
import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditService } from '../audit/audit.service.js';
import { LegalEntity } from '../auth/entities/legal-entity.entity.js';
import { loadEnv } from '../config/env.js';
import { KepVerifierService } from '../kep/kep-verifier.service.js';
import { matchesSignatureName, samePerson } from '../kep/utils/person-name.utils.js';
import type { ProjectsUser } from '../shared/interfaces/auth.interface.js';
import type { OfferDocument, OfferStatus } from '../shared/interfaces/billing.interface.js';
import type { KepSigner } from '../shared/interfaces/kep.interface.js';
import type { OfferDocumentDto } from './billing.dto.js';
import { BillingService } from './billing.service.js';
import { OfferSignature } from './entities/offer-signature.entity.js';
import { OfferGateService } from './offer-gate.service.js';
import { TERMS_SIGNER_ROLES, TERMS_VERSION } from './terms.constants.js';
import { buildOfferDocument } from './utils/offer-document.utils.js';

const sha256 = (data: Buffer) => createHash('sha256').update(data).digest('hex');

/**
 * The offer is accepted only with the qualified e-signature of the head of the company: the statement (the offer
 * text + the acceptance with the details of the company) is formed here, signed with the IIT widget or any KEP
 * program; the server checks the signature and that the signer is the head the statement names. The text and the
 * signature are kept in the database — the proof of the agreement.
 */
@Injectable()
export class OfferService {
  private readonly env = loadEnv();

  constructor(
    @InjectRepository(OfferSignature) private readonly signatures: Repository<OfferSignature>,
    @InjectRepository(LegalEntity) private readonly entities: Repository<LegalEntity>,
    private readonly billing: BillingService,
    private readonly kep: KepVerifierService,
    private readonly gate: OfferGateService,
    private readonly audit: AuditService,
  ) {}

  /** The head of the company signs (never a support access — it only looks). */
  private canSign(user: ProjectsUser) {
    return !user.support && TERMS_SIGNER_ROLES.includes(user.role);
  }

  private async entityOf(user: ProjectsUser): Promise<LegalEntity | null> {
    return user.legalEntityId ? this.entities.findOneBy({ id: user.legalEntityId }) : null;
  }

  async status(user: ProjectsUser): Promise<OfferStatus> {
    const entity = await this.entityOf(user);
    const signed = entity
      ? await this.signatures.findOne({
          where: { legalEntityId: entity.id, termsVersion: TERMS_VERSION, status: 'SIGNED' },
          order: { signedAt: 'DESC' },
        })
      : null;
    const inForce = !!entity && entity.offerVersion === TERMS_VERSION;
    return {
      version: TERMS_VERSION,
      required: this.gate.required(user, !!entity?.billingRequired),
      signed: inForce,
      signedAt: inForce ? entity.offerSignedAt : null,
      signerName: signed?.signerName ?? '',
      headName: entity ? `${entity.headPosition} ${entity.headName}`.trim() : '',
      head: {
        name: entity?.headName ?? '',
        position: entity?.headPosition ?? '',
        address: entity?.address ?? '',
      },
      entityName: entity?.name ?? '',
      canSign: !!entity && this.canSign(user),
      widget: {
        enabled: !!(this.env.signWidgetScriptUrl && this.env.signWidgetFrameUrl),
        scriptUrl: this.env.signWidgetScriptUrl,
        frameUrl: this.env.signWidgetFrameUrl,
      },
    };
  }

  /** A new statement of acceptance of the edition in force — the head signs exactly these bytes. */
  async document(user: ProjectsUser, dto: OfferDocumentDto, ip: string | null): Promise<OfferDocument> {
    const entity = await this.managed(user);
    const head = { headName: dto.headName, headPosition: dto.headPosition, address: dto.address ?? '' };
    const changed = (Object.keys(head) as (keyof typeof head)[]).filter((k) => entity[k] !== head[k]);
    if (changed.length) {
      await this.entities.update(entity.id, head);
      Object.assign(entity, head);
      await this.audit.record(user, 'COMPANY_HEAD', 'legal_entity', entity.id, changed, ip);
    }
    const terms = await this.billing.terms();
    const row = await this.signatures.save(
      this.signatures.create({
        legalEntityId: entity.id,
        termsVersion: TERMS_VERSION,
        document: '',
        documentSha256: '',
        requestedBy: user.id,
      }),
    );
    const text = buildOfferDocument({
      id: row.id,
      createdAt: row.createdAt,
      terms,
      entity: {
        fullName: entity.name,
        edrpou: entity.edrpou,
        address: entity.address,
        headPosition: entity.headPosition,
        headName: entity.headName,
      },
    });
    const bytes = Buffer.from(text, 'utf8');
    await this.signatures.update(row.id, { document: text, documentSha256: sha256(bytes) });
    return { id: row.id, fileName: `oferta-${entity.edrpou}-${TERMS_VERSION}.txt`, content: bytes.toString('base64') };
  }

  async sign(user: ProjectsUser, id: string, signatureBase64: string, ip: string | null): Promise<OfferStatus> {
    const entity = await this.managed(user);
    const row = await this.signatures.findOneBy({ id, legalEntityId: entity.id });
    if (!row) throw new NotFoundException('Документ не знайдено — сформуйте його ще раз');
    if (row.status === 'SIGNED') return this.status(user);
    if (row.termsVersion !== TERMS_VERSION) {
      throw new BadRequestException('Оферта оновилася — сформуйте документ ще раз і підпишіть нову редакцію');
    }
    const signature = Buffer.from(signatureBase64, 'base64');
    if (!signature.length) throw new BadRequestException('Додайте файл підпису');
    const check = await this.kep.verify(Buffer.from(row.document, 'utf8'), signature);
    this.assertHead(entity, check.signer);

    const now = new Date();
    await this.signatures.update(row.id, {
      status: 'SIGNED',
      signerName: check.signer.fullName.slice(0, 300),
      signerDrfoMasked: check.signer.drfoMasked,
      signerIssuer: check.signer.issuer.slice(0, 500),
      kepLevel: check.level,
      signature: check.der,
      signedBy: user.id,
      signedAt: now,
    });
    await this.entities.update(entity.id, { offerVersion: TERMS_VERSION, offerSignedAt: now });
    this.gate.forget(entity.id);
    await this.audit.record(user, 'OFFER_SIGNED', 'legal_entity', entity.id, ['offerVersion'], ip, TERMS_VERSION);
    return this.status(user);
  }

  /** The signer is the head the statement names; a key of an organization — of this company. */
  private assertHead(entity: LegalEntity, signer: KepSigner) {
    if (signer.edrpou && signer.edrpou !== entity.edrpou) {
      throw new BadRequestException(
        `Ключ належить іншій організації (код ${signer.edrpou}). Підпишіть ключем керівника цієї компанії.`,
      );
    }
    const head = entity.headName;
    // «Коваль Олена Іванівна» as in the certificate, or «Олена КОВАЛЬ» as in the documents
    if (!samePerson(signer.fullName, head) && !matchesSignatureName(signer.fullName, head)) {
      throw new BadRequestException(
        `Підписав «${signer.fullName}», а керівник у заяві — «${head || 'не вказано'}». ` +
          'Оферту підписує керівник своїм КЕП.',
      );
    }
  }

  private async managed(user: ProjectsUser): Promise<LegalEntity> {
    if (!this.canSign(user)) throw new ForbiddenException('Оферту від імені компанії підписує її керівник');
    const entity = await this.entityOf(user);
    if (!entity) throw new NotFoundException('Компанію не знайдено');
    return entity;
  }
}
