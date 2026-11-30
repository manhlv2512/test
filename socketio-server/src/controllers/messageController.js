'use strict';

const { normalizeClientId } = require('../rooms');

const MAX_CLIENTS_PER_REQUEST = 1000;

class MessageController {
  /** @param {import('../services/MessageService').MessageService} messageService */
  constructor(messageService) {
    this.messageService = messageService;
    this.emitMessage = this.emitMessage.bind(this);
  }

  /** POST /api/messages/emit */
  async emitMessage(req, res, next) {
    try {
      const validation = this.validateRequest(req.body);
      if (!validation.ok) {
        return res.status(400).json(validation.response);
      }

      const result = await this.messageService.emitToClients({
        data: req.body.data,
        clientIds: validation.clientIds,
      });

      return res.status(200).json({
        ok: true,
        event: result.event,
        requestedClientCount: req.body.clientIds.length,
        uniqueClientCount: result.uniqueClientCount,
        delivered: result.delivered,
        offline: result.offline,
      });
    } catch (err) {
      return next(err);
    }
  }

  validateRequest(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return this.invalid('Request body phải là JSON object');
    }
    if (!Object.prototype.hasOwnProperty.call(body, 'data')) {
      return this.invalid('Thiếu trường data');
    }
    if (!Array.isArray(body.clientIds) || body.clientIds.length === 0) {
      return this.invalid('clientIds phải là array không rỗng');
    }
    if (body.clientIds.length > MAX_CLIENTS_PER_REQUEST) {
      return this.invalid(
        `Mỗi request chỉ được tối đa ${MAX_CLIENTS_PER_REQUEST} clientIds`,
      );
    }

    const clientIds = body.clientIds.map(normalizeClientId);
    const invalidIndexes = clientIds
      .map((clientId, index) => (clientId === null ? index : null))
      .filter((index) => index !== null);

    if (invalidIndexes.length > 0) {
      return {
        ok: false,
        response: {
          ok: false,
          error: 'clientIds chỉ được chứa chuỗi không rỗng hoặc số hữu hạn',
          invalidIndexes,
        },
      };
    }

    return { ok: true, clientIds };
  }

  invalid(error) {
    return { ok: false, response: { ok: false, error } };
  }
}

module.exports = { MAX_CLIENTS_PER_REQUEST, MessageController };
