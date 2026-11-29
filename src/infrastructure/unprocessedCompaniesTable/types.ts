export interface UnprocessedCompany {
  nif: number;
  timestamp: number;
  sicaeRetryCount: number;
  nifPtRetryCount: number;
}

export type RetryCountColumn = "sicaeRetryCount" | "nifPtRetryCount";

export const MAX_UNPROCESSED_COMPANIES = 30;
