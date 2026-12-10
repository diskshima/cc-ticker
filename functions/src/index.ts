import { onRequest } from 'firebase-functions/v2/https';
import {
  LINE_CHANNEL_ACCESS_TOKEN, LINE_CHANNEL_SECRET, LINE_HEADER_NAME, handleLineRequest,
} from './lineProcessor';
import { handleDialogFlowRequest } from './dfProcessor';

const hasLineHeader = request => !!request.headers[LINE_HEADER_NAME];

const quoteHandler = async (request, response) => {
  console.log(`Request headers: ${JSON.stringify(request.headers)}`);
  console.log(`Request body: ${JSON.stringify(request.body)}`);

  if (hasLineHeader(request)) {
    await handleLineRequest(request, response);
  } else {
    await handleDialogFlowRequest(request, response);
  }
};

export const quote = onRequest(
  { secrets: [LINE_CHANNEL_SECRET, LINE_CHANNEL_ACCESS_TOKEN] },
  quoteHandler,
);
