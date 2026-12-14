'use strict';

const USER_ROOM_PREFIX = process.env.USER_ROOM_PREFIX || 'user_';
const MAX_CLIENT_ID_LENGTH = Number(process.env.MAX_CLIENT_ID_LENGTH) || 128;

/**
 * Chuẩn hóa clientId dùng chung cho handshake và HTTP API.
 * Chấp nhận chuỗi không rỗng hoặc số hữu hạn.
 *
 * @param {unknown} value
 * @returns {string|null}
 */
function normalizeClientId(value) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    value = String(value);
  }

  if (typeof value !== 'string') {
    return null;
  }

  const clientId = value.trim();
  if (!clientId || clientId.length > MAX_CLIENT_ID_LENGTH) {
    return null;
  }

  return clientId;
}

/**
 * @param {string} clientId
 * @returns {string}
 */
function getUserRoomName(clientId) {
  return `${USER_ROOM_PREFIX}${clientId}`;
}

module.exports = {
  MAX_CLIENT_ID_LENGTH,
  USER_ROOM_PREFIX,
  getUserRoomName,
  normalizeClientId,
};
