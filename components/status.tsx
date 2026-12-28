import {
  AlertCircle,
  ArrowLeftRight,
  Check,
  CircleCheck,
  Clock3,
  Copy,
  FileX2,
  Info,
  MinusCircle,
  X,
} from "lucide-react";
import type { ReviewStatus, ValidationStatus } from "@/lib/types";

const validationMeta = {
  Clean: [CircleCheck, "green"],
  "Possible Duplicate": [Copy, "amber"],
  "Missing Information": [Info, "amber"],
  "Amount Mismatch": [ArrowLeftRight, "red"],
  "Missing Receipt": [FileX2, "red"],
} as const;
const reviewMeta = {
  "Needs Review": [Clock3, "neutral"],
  Approved: [Check, "green"],
  "Information Requested": [Info, "blue"],
  Rejected: [X, "red"],
  "Confirmed Duplicate": [Copy, "red"],
} as const;

export function Status({ value }: { value: ValidationStatus | ReviewStatus }) {
  const [Icon, color] =
    value in validationMeta ? validationMeta[value as ValidationStatus] : reviewMeta[value as ReviewStatus];
  return (
    <span className={`status status-${color}`}>
      <Icon size={13} aria-hidden="true" />
      {value}
    </span>
  );
}

export const checkIcons = {
  Pass: CircleCheck,
  Warning: AlertCircle,
  Critical: AlertCircle,
  Unverified: MinusCircle,
};
