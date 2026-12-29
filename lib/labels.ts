import type { Kind } from "./engine/types";

export const KIND_LABEL: Record<Kind, string> = { text: "Text", number: "Number", date: "Date", written: "Written by Gemini", formula: "Calculation" };
export const ROLE_LABEL = { engineer: "Engineer", lead: "Lead engineer" } as const;

const day = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
export const formatDate = (date: Date) => day.format(date);
