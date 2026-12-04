'use strict';

function shouldClearAuthState({ ownsSocket, registered, statusCode, loggedOutCodes = [] }) {
  if (!ownsSocket) return false;
  if (!registered) return true;
  if (statusCode === undefined || statusCode === null || statusCode === '') return false;
  const normalizedStatus = Number(statusCode);
  return Number.isFinite(normalizedStatus)
    && loggedOutCodes.some(code => Number(code) === normalizedStatus);
}

module.exports = { shouldClearAuthState };
