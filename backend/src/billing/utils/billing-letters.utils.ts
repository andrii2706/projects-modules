import { accountLetter } from '../../auth/utils/account-letters.utils.js';
import type { Letter } from '../../notifications/utils/letters.utils.js';
import { formatUa, formatUah } from './billing.utils.js';

/**
 * The letters of the payment: only the number, the amount and the dates — never the work of the company. The
 * button opens the page «Оплата» (after the sign-in).
 */
const WHY = 'Ви отримали лист, бо керуєте оплатою «Керування проєктами» у своїй компанії.';

export function invoiceIssuedLetter(i: { number: string; total: number; dueDate: string }, url: string): Letter {
  return accountLetter(
    `Рахунок № ${i.number}`,
    [
      `Виставлено рахунок на ${formatUah(i.total)} за доступ до «Керування проєктами».`,
      `Оплатіть до ${formatUa(i.dueDate)} і вкажіть номер рахунку в призначенні платежу — оплата зарахується сама.`,
      'Рахунок у вкладенні (PDF); його також можна завантажити на сторінці «Оплата».',
    ],
    { url, label: 'Відкрити «Оплата»' },
    WHY,
  );
}

/** The invoice sent again by a head of the company or the administrator — to whoever pays (an accountant). */
export function invoiceSentLetter(
  i: { number: string; total: number; dueDate: string },
  company: string,
  url: string,
): Letter {
  return accountLetter(
    `Рахунок № ${i.number} для ${company}`,
    [
      `Рахунок на ${formatUah(i.total)} за доступ до «Керування проєктами» — у вкладенні (PDF).`,
      `Оплатіть до ${formatUa(i.dueDate)} і вкажіть номер рахунку в призначенні платежу — оплата зарахується сама.`,
    ],
    { url, label: 'Відкрити «Оплата»' },
    'Ви отримали лист, бо цей рахунок надіслали вам із «Керування проєктами».',
  );
}

/** The invoice for the next period — the paid one ends soon. */
export function renewLetter(i: { number: string; total: number; dueDate: string }, until: string, url: string): Letter {
  return accountLetter(
    'Продовження доступу',
    [
      `Доступ до «Керування проєктами» оплачено до ${formatUa(until)}. Щоб працювати далі без перерви, оплатіть рахунок № ${i.number} на ${formatUah(i.total)} до ${formatUa(i.dueDate)}.`,
      'Рахунок у вкладенні (PDF). Вкажіть його номер у призначенні платежу — оплата зарахується сама.',
    ],
    { url, label: 'Відкрити «Оплата»' },
    WHY,
  );
}

export function invoicePaidLetter(i: { number: string; total: number }, paidUntil: string, url: string): Letter {
  return accountLetter(
    'Оплату отримано',
    [
      `Рахунок № ${i.number} на ${formatUah(i.total)} оплачено.`,
      `Доступ до «Керування проєктами» — до ${formatUa(paidUntil)} включно.`,
    ],
    { url, label: 'Відкрити «Оплата»' },
    WHY,
  );
}

/** To the seller: a company asked for an invoice (a plan or the next period). */
export function vendorInvoiceLetter(i: { number: string; total: number }, company: string, edrpou: string): Letter {
  return accountLetter(
    `Новий рахунок № ${i.number}`,
    [
      `Компанія ${company} (ЄДРПОУ ${edrpou}) отримала рахунок на ${formatUah(i.total)}.`,
      'Оплату з виписки банку модуль зарахує сам; якщо ні — вона чекатиме в розділі «Оплати модуля».',
    ],
    null,
    'Ви отримали лист, бо ваш email вказано в реквізитах продавця «Керування проєктами».',
  );
}

/** To the seller: a company asks for Enterprise — what it wrote is on «Оплати модуля», never in the letter. */
export function enterpriseRequestLetter(company: string, edrpou: string): Letter {
  return accountLetter(
    'Заявка Enterprise',
    [
      `Компанія ${company} (ЄДРПОУ ${edrpou}) хоче працювати за тарифом Enterprise.`,
      'Її побажання — у розділі «Оплати модуля». Погодьте умови й виставте рахунок там же.',
    ],
    null,
    'Ви отримали лист, бо ваш email вказано в реквізитах продавця «Керування проєктами».',
  );
}
