import {reviewMessage} from './reviewPolicy.mjs';
export const applicationReview=import.meta.env.VITE_APPLICATION_REVIEW==='true';
export function assertReviewWritable(){if(applicationReview)throw new Error(reviewMessage);}
