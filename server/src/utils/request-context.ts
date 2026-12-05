import { AsyncLocalStorage } from "node:async_hooks";

const requestContext = new AsyncLocalStorage<{ requestId: string }>();

export const runWithRequestId = <T>(
  requestId: string,
  callback: () => T
) => requestContext.run({ requestId }, callback);

export const getRequestId = () => requestContext.getStore()?.requestId;
