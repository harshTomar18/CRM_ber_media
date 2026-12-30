const express = require('express');
const { rateLimit } = require('express-rate-limit');
const controller = require('./proposal.controller');
const { validate } = require('../../middleware/validate.middleware');
const { env } = require('../../config/env');
const { publicResponseSchema, publicCommentSchema } = require('./proposal.validation');

const router = express.Router();

const publicLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  skip: () => env.nodeEnv === 'test',
});

router.use(publicLimiter);

router.get('/:token', controller.publicView);
router.get('/:token/pdf', controller.publicPdf);
router.post('/:token/accept', validate(publicResponseSchema), controller.publicAccept);
router.post('/:token/reject', validate(publicResponseSchema), controller.publicReject);
router.post('/:token/request-changes', validate(publicResponseSchema), controller.publicRequestChanges);
router.post('/:token/comments', validate(publicCommentSchema), controller.publicComment);

module.exports = router;
