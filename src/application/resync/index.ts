import { scanTable } from "../../infrastructure/companiesTable";
import type { Company } from "../../infrastructure/companiesTable/types";
import { addCompanyToProcess } from "../../infrastructure/unprocessedCompaniesTable";
import type { DynamoDBFilter } from "../../infrastructure/utils/aws/dynamo/utils";

export const handler = async (): Promise<void> => {
  const filters: DynamoDBFilter[] = [
    // {
    //   column: "caeRev3",
    //   comparator: "attribute_not_exists",
    //   value: undefined
    // },
    {
      column: "name",
      comparator: "=",
      value: "NOT_FOUND"
    }
  ];
  const affectedCompanies: Company[] = await scanTable(filters);
  console.log("count", affectedCompanies.length);

  for (const company of affectedCompanies) {
    console.log(company);
    await addCompanyToProcess(company.nif);
    // await saveCompanyInAlgolia(company);
  }
};
