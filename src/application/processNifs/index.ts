import { getCredits } from "../../infrastructure/nif-pt";
import {
  deleteBatch,
  getUnprocessedCompanies,
  incrementRetryCount,
  MAX_RETRIES
} from "../../infrastructure/unprocessedCompaniesTable";
import {
  MAX_UNPROCESSED_COMPANIES,
  type UnprocessedCompany
} from "../../infrastructure/unprocessedCompaniesTable/types";
import { MAX_ITEMS_PER_BATCH } from "../../infrastructure/utils/aws/dynamo/utils";
import { logMessage } from "../../infrastructure/utils/logger";
import { processNifWithNifPt, processNifWithSicae } from "./service";

export const handler = async (): Promise<void> => {
  const rows = await getUnprocessedCompanies(MAX_UNPROCESSED_COMPANIES);
  if (rows.length === 0) {
    logMessage("No rows to process");
    return;
  }

  let { unprocessedSicaeRows, unprocessedNifPtRows } = rows.reduce(
    (acum, row) => {
      if (row.sicaeRetryCount <= MAX_RETRIES) {
        acum.unprocessedSicaeRows.push(row);
      }
      if (row.nifPtRetryCount <= MAX_RETRIES) {
        acum.unprocessedNifPtRows.push(row);
      }
      return acum;
    },
    {
      unprocessedSicaeRows: [],
      unprocessedNifPtRows: []
    } as {
      unprocessedSicaeRows: UnprocessedCompany[];
      unprocessedNifPtRows: UnprocessedCompany[];
    }
  );

  const nifsToDelete: number[] = [];

  for (const row of unprocessedSicaeRows) {
    const { nif } = row;
    const processed = await processNifWithSicae(nif);
    if (processed) {
      nifsToDelete.push(nif);
    } else {
      unprocessedNifPtRows.push(row);
      await incrementRetryCount(nif, "sicaeRetryCount");
    }
  }

  if (unprocessedNifPtRows.length > 0) {
    const credits = await getCredits();

    if (credits.minute === 0 || credits.hour === 0 || credits.day === 0 || credits.month === 0) {
      logMessage("Nif.pt minute limits exceeded", credits);
    } else {
      // I can only search on NIF.pt the amount of available credits
      if (unprocessedNifPtRows.length > credits.minute) {
        unprocessedNifPtRows = unprocessedNifPtRows.slice(0, credits.minute);
      }

      for (const { nif } of unprocessedNifPtRows) {
        const wasProcessed = await processNifWithNifPt(nif);
        if (wasProcessed) {
          nifsToDelete.push(nif);
        } else {
          await incrementRetryCount(nif, "nifPtRetryCount");
        }
      }
    }
  }

  while (nifsToDelete.length > 0) {
    const batch = nifsToDelete.splice(0, MAX_ITEMS_PER_BATCH);

    await deleteBatch(batch);
  }
};
