const rupees = new Intl.NumberFormat("en-IN", {
  style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 2,
});
const calendar = new Intl.DateTimeFormat("en-IN", {
  day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata",
});
const clock = new Intl.DateTimeFormat("en-IN", {
  hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata", timeZoneName: "short",
});

export function money(value: number | null | undefined) {
  return value == null ? "—" : rupees.format(value);
}

export function date(value: string | null) {
  return value === null ? "Missing" : calendar.format(new Date(value));
}

export function dateTime(value: string) {
  return `${date(value)} · ${clock.format(new Date(value))}`;
}
