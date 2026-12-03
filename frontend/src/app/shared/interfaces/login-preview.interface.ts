/** A card of the board drawn on the sign-in page (made-up data, a picture of what the module does). */
export interface PreviewCard {
  key: string;
  title: string;
  label?: { text: string; tone: 'blue' | 'green' | 'amber' | 'red' };
  initials: string;
  due?: string;
  done?: boolean;
}

export interface PreviewColumn {
  title: string;
  count: string;
  cards: PreviewCard[];
}
