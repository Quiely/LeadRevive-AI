// The daily counters in Postgres and reports use the dealership's UK calendar.
const calendar = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit",
});

export function ukDate(instant = new Date()): string {
  const fields = calendar.formatToParts(instant);
  const part = (key: string) => fields.find(item => item.type === key)!.value;
  return [part("year"), part("month"), part("day")].join("-");
}
