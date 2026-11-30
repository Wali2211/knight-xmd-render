'use strict';

function shouldClearAuthState({ ownsSocket, registered, statusCode, loggedOutCodes = [] }) {
  if (!ownsSocket) return false;
  if (!registered) return true;
  return loggedOutCodes.includes(statusCode);
}

module.exports = { shouldClearAuthState };
