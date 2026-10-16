import { createErrorCode, TErrorCodeValue } from 'src/app/app.validation';
import { MAX_REFRESH_RANGE_IN_DAYS } from './product-analysis.constants';

export const PRODUCT_ANALYSIS_NOT_FOUND = 'PRODUCT_ANALYSIS_NOT_FOUND';
export const CAN_NOT_REFRESH_PRODUCT_ANALYSIS_MANUALLY_FROM_0H_TO_2H =
  'CAN_NOT_REFRESH_PRODUCT_ANALYSIS_MANUALLY_FROM_0H_TO_2H';
export const START_DATE_ONLY_SMALLER_OR_EQUAL_END_DATE =
  'START_DATE_ONLY_SMALLER_OR_EQUAL_END_DATE';
export const START_DATE_AND_END_DATE_REQUIRED =
  'START_DATE_AND_END_DATE_REQUIRED';
export const EXPORT_PRODUCT_ANALYSIS_ERROR = 'EXPORT_PRODUCT_ANALYSIS_ERROR';
export const REFRESH_RANGE_EXCEED_MAX_DAYS = 'REFRESH_RANGE_EXCEED_MAX_DAYS';

export type TProductAnalysisErrorCodeKey =
  | typeof CAN_NOT_REFRESH_PRODUCT_ANALYSIS_MANUALLY_FROM_0H_TO_2H
  | typeof START_DATE_ONLY_SMALLER_OR_EQUAL_END_DATE
  | typeof PRODUCT_ANALYSIS_NOT_FOUND
  | typeof START_DATE_AND_END_DATE_REQUIRED
  | typeof EXPORT_PRODUCT_ANALYSIS_ERROR
  | typeof REFRESH_RANGE_EXCEED_MAX_DAYS;

export type TProductAnalysisErrorCode = Record<
  TProductAnalysisErrorCodeKey,
  TErrorCodeValue
>;

// 139501 - 139999
export const ProductAnalysisValidation: TProductAnalysisErrorCode = {
  PRODUCT_ANALYSIS_NOT_FOUND: createErrorCode(
    139501,
    'Product analysis not found',
  ),
  CAN_NOT_REFRESH_PRODUCT_ANALYSIS_MANUALLY_FROM_0H_TO_2H: createErrorCode(
    139502,
    'Can not refresh product analysis manually from 0h to 2h',
  ),
  START_DATE_ONLY_SMALLER_OR_EQUAL_END_DATE: createErrorCode(
    139503,
    'Start date only smaller or equal end date',
  ),
  START_DATE_AND_END_DATE_REQUIRED: createErrorCode(
    139504,
    'Start date and end date are required',
  ),
  EXPORT_PRODUCT_ANALYSIS_ERROR: createErrorCode(
    139505,
    'Error when exporting product analysis',
  ),
  REFRESH_RANGE_EXCEED_MAX_DAYS: createErrorCode(
    139506,
    `Refresh range must not exceed ${MAX_REFRESH_RANGE_IN_DAYS} days`,
  ),
};
