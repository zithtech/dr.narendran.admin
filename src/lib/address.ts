export interface AddressFields {
  /** Older records keep the whole address in this one field. */
  address?: string | null | undefined;
  address_line_1?: string | null | undefined;
  address_line_2?: string | null | undefined;
  city?: string | null | undefined;
  district?: string | null | undefined;
  state?: string | null | undefined;
  pincode?: string | null | undefined;
}

const join = (...parts: (string | null | undefined)[]) =>
  parts
    .map((p) => p?.trim())
    .filter(Boolean)
    .join(', ');

/** An address as two lines (street, then city) and as one text. All empty when there is none. */
export function addressLines(a: AddressFields): { main: string; sub: string; full: string } {
  const street = join(a.address_line_1, a.address_line_2);
  const place = join(a.city, a.district, a.state, a.pincode);
  const full = join(street, place) || join(a.address);
  return { main: street || full, sub: street ? place : '', full };
}
