import { Column, Entity, PrimaryColumn } from 'typeorm';

/** The tickets of the portal already used — one ticket opens the module once, on every server of it. */
@Entity('used_sso_tickets')
export class UsedTicket {
  @PrimaryColumn({ type: 'varchar', length: 64 })
  jti: string;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt: Date;
}
