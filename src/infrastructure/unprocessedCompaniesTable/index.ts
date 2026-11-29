import type { ScanCommandOutput } from "@aws-sdk/lib-dynamodb";
import { ScanCommand } from "@aws-sdk/lib-dynamodb";
import { batchWrite, type RequestItemsValue } from "../utils/aws/dynamo/batchWrite";
import { describeTable } from "../utils/aws/dynamo/describeTable";
import { putItem } from "../utils/aws/dynamo/putItem";
import { updateItem } from "../utils/aws/dynamo/updateItem";
import { getDynamoInstance } from "../utils/aws/dynamo/utils";
import { getEnvironmentVariable } from "../utils/getEnvironmentVariable";
import type { RetryCountColumn, UnprocessedCompany } from "./types";

const UNPROCESSED_COMPANIES_TABLE = getEnvironmentVariable("UNPROCESSED_COMPANIES_TABLE");

export const MAX_RETRIES = 1;
/**
 * Get a specified number of unprocessed companies
 * @param {number} limit - Number of unprocessed companies to retrieve
 */
export const getUnprocessedCompanies = async (limit: number): Promise<UnprocessedCompany[]> => {
  const db = getDynamoInstance();

  const companies: UnprocessedCompany[] = [];
  let outputResult: ScanCommandOutput;

  let exclusiveStartKey: ScanCommandOutput["LastEvaluatedKey"] | undefined = undefined;

  do {
    outputResult = await db.send(
      new ScanCommand({
        TableName: UNPROCESSED_COMPANIES_TABLE,
        Limit: limit - companies.length,
        ExclusiveStartKey: exclusiveStartKey,

        FilterExpression:
          "(attribute_not_exists(sicaeRetryCount) OR sicaeRetryCount < :maxRetries) OR (attribute_not_exists(nifPtRetryCount) OR nifPtRetryCount < :maxRetries)",
        ExpressionAttributeValues: {
          ":maxRetries": MAX_RETRIES
        }
      })
    );

    const items = outputResult.Items as UnprocessedCompany[];
    if (items?.length) {
      companies.push(...items);

      exclusiveStartKey = outputResult.LastEvaluatedKey;
    }
  } while (outputResult.LastEvaluatedKey && companies.length < limit);

  return companies;
};

export const deleteBatch = async (nifs: number[]): Promise<void> => {
  const deleteRequests: RequestItemsValue = nifs.map(nif => ({
    DeleteRequest: {
      Key: {
        nif
      }
    }
  }));

  await batchWrite(UNPROCESSED_COMPANIES_TABLE, deleteRequests);
};

export const addCompanyToProcess = async (nif: number): Promise<void> => {
  const item: UnprocessedCompany = {
    nif,
    timestamp: Date.now(),
    sicaeRetryCount: 0,
    nifPtRetryCount: 0
  };

  await putItem(UNPROCESSED_COMPANIES_TABLE, item);
};

export const getUnprocessedCompaniesTableMetadata = async () => await describeTable(UNPROCESSED_COMPANIES_TABLE);

export const incrementRetryCount = async (nif: number, column: RetryCountColumn): Promise<void> => {
  await updateItem({
    TableName: UNPROCESSED_COMPANIES_TABLE,
    Key: { nif },
    UpdateExpression: "SET #retryColumn = if_not_exists(#retryColumn, :zero) + :inc",
    ExpressionAttributeNames: {
      "#retryColumn": column
    },
    ExpressionAttributeValues: {
      ":zero": 0,
      ":inc": 1
    }
  });
};
