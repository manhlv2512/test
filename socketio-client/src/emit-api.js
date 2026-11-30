'use strict';

const { MessageApiClient } = require('./apiClient');

async function main() {
  const [clientIdsArg, dataArg] = process.argv.slice(2);
  if (!clientIdsArg || !dataArg) {
    console.error(
      "Cú pháp: npm run emit-api -- <clientId1,clientId2> '<data-json>'",
    );
    process.exit(1);
  }

  const clientIds = clientIdsArg
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);

  let data;
  try {
    data = JSON.parse(dataArg);
  } catch {
    console.error('data-json không phải JSON hợp lệ');
    process.exit(1);
  }

  const api = new MessageApiClient();
  const result = await api.emitMessage(data, clientIds);
  console.log(JSON.stringify(result, null, 2));
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
