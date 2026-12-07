import type { CalendarEntry, NewEntryInput, StoredStrategy, Strategy } from "@aou/shared";
import { json } from "../../shared/api/http";

export const planningApi = {
  strategy: (bid: string) => json<StoredStrategy>("GET", `/businesses/${bid}/strategy`),
  makeStrategy: (bid: string) => json<StoredStrategy>("POST", `/businesses/${bid}/strategy`),
  approveStrategy: (bid: string) => json<StoredStrategy>("POST", `/businesses/${bid}/strategy/approve`),
  updateStrategy: (bid: string, strategy: Strategy) => json<StoredStrategy>("PUT", `/businesses/${bid}/strategy`, strategy),
  calendar: (bid: string) => json<CalendarEntry[]>("GET", `/businesses/${bid}/calendar`),
  makeCalendar: (bid: string, startDate: string, weeks: number) => json<CalendarEntry[]>("POST", `/businesses/${bid}/calendar`, { startDate, weeks }),
  editEntry: (id: string, patch: { topic?: string; date?: string; channel?: string; pillar?: string }) => json<CalendarEntry>("PATCH", `/calendar/${id}`, patch),
  addEntry: (bid: string, entry: NewEntryInput) => json<CalendarEntry>("POST", `/businesses/${bid}/calendar/entries`, entry),
  deleteEntry: (id: string) => json<{ deleted: boolean }>("DELETE", `/calendar/${id}`),
  approveCalendar: (bid: string) => json<{ approved: number }>("POST", `/businesses/${bid}/calendar/approve`),
};
