'use strict';

const express = require('express');

/**
 * Route giữ dạng function vì không có state riêng.
 *
 * @param {import('../controllers/messageController').MessageController} controller
 */
function createMessageRouter(controller) {
  const router = express.Router();
  router.post('/emit', controller.emitMessage);
  return router;
}

module.exports = { createMessageRouter };
