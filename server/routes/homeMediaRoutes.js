import express from 'express';
import { getPublicHomeMedia } from '../controllers/homeMediaController.js';

const router = express.Router();

router.get('/', getPublicHomeMedia);

export default router;
