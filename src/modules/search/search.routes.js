import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { validate } from '../../middleware/validate.js';
import { search } from './search.controller.js';
import { searchQuerySchema } from './search.validation.js';

export const searchRouter = Router();

searchRouter.get('/search', authenticate, validate(searchQuerySchema, 'query'), search);
