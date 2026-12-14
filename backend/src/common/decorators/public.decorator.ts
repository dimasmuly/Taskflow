import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Opts a route out of mandatory authentication. A valid token is still read
 * when present, so public routes can tell who is calling.
 */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
