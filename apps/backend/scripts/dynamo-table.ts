import { DynamoError, getDynamo } from '#src/providers/db/dynamo-main.js'

/** Creates the table where SST does not: locally, or on AWS for a backend that runs elsewhere. */
const { table, call } = getDynamo()

for (let attempt = 1; ; attempt++) {
  try {
    // The same as in sst.config.ts
    await call('CreateTable', {
      TableName: table,
      AttributeDefinitions: [
        { AttributeName: 'userId', AttributeType: 'S' },
        { AttributeName: 'itemId', AttributeType: 'S' },
      ],
      KeySchema: [
        { AttributeName: 'userId', KeyType: 'HASH' },
        { AttributeName: 'itemId', KeyType: 'RANGE' },
      ],
      // Only provisioned capacity is free: 25 of each, shared by all your tables.
      BillingMode: 'PROVISIONED',
      ProvisionedThroughput: { ReadCapacityUnits: 5, WriteCapacityUnits: 5 },
    })
    console.log(`Created the table ${table}`)
    break
  }
  catch (error) {
    if (error instanceof DynamoError && error.codes.includes('ResourceInUseException')) {
      console.log(`The table ${table} exists already`)
      break
    }
    // The local one may still be starting.
    if (error instanceof DynamoError || attempt === 30)
      throw error
    await new Promise(resolve => setTimeout(resolve, 1000))
  }
}
