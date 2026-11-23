import { createErrorCode, TErrorCodeValue } from 'src/app/app.validation';

export const MENU_NOT_FOUND = 'MENU_NOT_FOUND';
export const TEMPLATE_EXIST = 'TEMPLATE_EXIST';
export const INVALID_DATE = 'INVALID_DATE';
export const CREATE_MENU_FAILED = 'CREATE_MENU_FAILED';
export const UPDATE_MENU_FAILED = 'UPDATE_MENU_FAILED';
export const ACCESS_DENIED_PRIVATE_MENU = 'ACCESS_DENIED_PRIVATE_MENU';
export const MENU_DATE_EXIST = 'MENU_DATE_EXIST';
export const TARGET_MENU_EXIST = 'TARGET_MENU_EXIST';
export const DUPLICATE_TARGET_DATE = 'DUPLICATE_TARGET_DATE';
export const TARGET_DATE_IN_PAST = 'TARGET_DATE_IN_PAST';
export const SOURCE_AND_TARGET_MENU_SAME = 'SOURCE_AND_TARGET_MENU_SAME';
export const MENU_NOT_SAME_BRANCH = 'MENU_NOT_SAME_BRANCH';
export const CLONE_MENU_FAILED = 'CLONE_MENU_FAILED';
export const COPY_MENU_ITEMS_FAILED = 'COPY_MENU_ITEMS_FAILED';
export const INVALID_TARGET_DATES = 'INVALID_TARGET_DATES';
export const INVALID_SOURCE_MENU_SLUG = 'INVALID_SOURCE_MENU_SLUG';
export const INVALID_CLONE_MENU_OPTION = 'INVALID_CLONE_MENU_OPTION';
export const RESTORE_MENU_FAILED = 'RESTORE_MENU_FAILED';
export const INVALID_MENU_ITEM_SLUGS = 'INVALID_MENU_ITEM_SLUGS';
export const INVALID_MENU_ITEM_LOCK_STATUS = 'INVALID_MENU_ITEM_LOCK_STATUS';
export const MENU_ITEMS_NOT_IN_MENU = 'MENU_ITEMS_NOT_IN_MENU';
export const LOCK_MENU_ITEMS_FAILED = 'LOCK_MENU_ITEMS_FAILED';
export const DELETE_MENU_ITEMS_FAILED = 'DELETE_MENU_ITEMS_FAILED';

export type TMenuErrorCodeKey =
  | typeof INVALID_DATE
  | typeof TEMPLATE_EXIST
  | typeof MENU_NOT_FOUND
  | typeof CREATE_MENU_FAILED
  | typeof UPDATE_MENU_FAILED
  | typeof ACCESS_DENIED_PRIVATE_MENU
  | typeof MENU_DATE_EXIST
  | typeof TARGET_MENU_EXIST
  | typeof DUPLICATE_TARGET_DATE
  | typeof TARGET_DATE_IN_PAST
  | typeof SOURCE_AND_TARGET_MENU_SAME
  | typeof MENU_NOT_SAME_BRANCH
  | typeof CLONE_MENU_FAILED
  | typeof COPY_MENU_ITEMS_FAILED
  | typeof INVALID_TARGET_DATES
  | typeof INVALID_SOURCE_MENU_SLUG
  | typeof INVALID_CLONE_MENU_OPTION
  | typeof RESTORE_MENU_FAILED
  | typeof INVALID_MENU_ITEM_SLUGS
  | typeof INVALID_MENU_ITEM_LOCK_STATUS
  | typeof MENU_ITEMS_NOT_IN_MENU
  | typeof LOCK_MENU_ITEMS_FAILED
  | typeof DELETE_MENU_ITEMS_FAILED;

export type TMenuErrorCode = Record<TMenuErrorCodeKey, TErrorCodeValue>;

// 117000 - 118000
export const MenuValidation: TMenuErrorCode = {
  INVALID_DATE: createErrorCode(117001, 'Date is invalid'),
  MENU_NOT_FOUND: createErrorCode(117002, 'Menu not found'),
  TEMPLATE_EXIST: createErrorCode(117003, 'Template menu already exist'),
  CREATE_MENU_FAILED: createErrorCode(117004, 'Create menu failed'),
  UPDATE_MENU_FAILED: createErrorCode(117005, 'Update menu failed'),
  ACCESS_DENIED_PRIVATE_MENU: createErrorCode(
    117006,
    'Access denied private menu',
  ),
  MENU_DATE_EXIST: createErrorCode(117007, 'Menu already exist for this date'),
  TARGET_MENU_EXIST: createErrorCode(
    117008,
    'Menu already exist at target date, enable overwrite to replace its items',
  ),
  DUPLICATE_TARGET_DATE: createErrorCode(117009, 'Target dates are duplicated'),
  TARGET_DATE_IN_PAST: createErrorCode(
    117010,
    'Target date must not be in the past',
  ),
  SOURCE_AND_TARGET_MENU_SAME: createErrorCode(
    117011,
    'Source menu and target menu must be different',
  ),
  MENU_NOT_SAME_BRANCH: createErrorCode(
    117012,
    'Source menu and target menu must belong to the same branch',
  ),
  CLONE_MENU_FAILED: createErrorCode(117013, 'Clone menu failed'),
  COPY_MENU_ITEMS_FAILED: createErrorCode(117014, 'Copy menu items failed'),
  INVALID_TARGET_DATES: createErrorCode(117015, 'Target dates are invalid'),
  INVALID_SOURCE_MENU_SLUG: createErrorCode(
    117016,
    'Source menu slug is invalid',
  ),
  INVALID_CLONE_MENU_OPTION: createErrorCode(
    117017,
    'Clone menu option is invalid',
  ),
  RESTORE_MENU_FAILED: createErrorCode(117018, 'Restore menu failed'),
  INVALID_MENU_ITEM_SLUGS: createErrorCode(
    117019,
    'Menu item slugs are invalid',
  ),
  INVALID_MENU_ITEM_LOCK_STATUS: createErrorCode(
    117020,
    'Lock status of menu items is invalid',
  ),
  MENU_ITEMS_NOT_IN_MENU: createErrorCode(
    117021,
    'Menu items not found in this menu',
  ),
  LOCK_MENU_ITEMS_FAILED: createErrorCode(117022, 'Lock menu items failed'),
  DELETE_MENU_ITEMS_FAILED: createErrorCode(117023, 'Delete menu items failed'),
};
