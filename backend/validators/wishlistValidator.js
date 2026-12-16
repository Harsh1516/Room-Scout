import { z } from 'zod';
import { mongoIdSchema } from './commonValidator.js';

export const toggleWishlistSchema = z.object({
  stayId: mongoIdSchema,
  action: z.enum(['add', 'remove', 'toggle']).optional(),
});

export const wishlistParamSchema = z.object({
  stayId: mongoIdSchema,
});
