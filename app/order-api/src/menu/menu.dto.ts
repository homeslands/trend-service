import { AutoMap } from '@automapper/classes';
import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsDate,
  IsNotEmpty,
  IsOptional,
  IsString,
} from 'class-validator';
import {
  INVALID_CLONE_MENU_OPTION,
  INVALID_DATE,
  INVALID_MENU_ITEM_LOCK_STATUS,
  INVALID_MENU_ITEM_SLUGS,
  INVALID_SOURCE_MENU_SLUG,
  INVALID_TARGET_DATES,
} from './menu.validation';
import { MAX_BULK_MENU_ITEMS, MAX_CLONE_MENU_DATES } from './menu.constants';
import { Transform, Type } from 'class-transformer';
import { MenuItemResponseDto } from 'src/menu-item/menu-item.dto';
import { INVALID_BRANCH_SLUG } from 'src/branch/branch.validation';
import { BaseQueryDto } from 'src/app/base.dto';
import { BranchResponseDto } from 'src/branch/branch.dto';

export class CreateMenuDto {
  @AutoMap()
  @ApiProperty({ description: 'The day of menu', example: '2024-12-20' })
  @IsNotEmpty({ message: INVALID_DATE })
  @Type(() => Date)
  date: Date;

  @AutoMap()
  @ApiProperty({ description: 'The name of catalog', example: '6c661e85' })
  @IsNotEmpty({ message: INVALID_BRANCH_SLUG })
  branchSlug: string;

  @AutoMap()
  @ApiProperty({
    description: 'Determine the menu template',
    default: false,
    type: Boolean,
  })
  @Type(() => Boolean)
  @IsOptional()
  isTemplate: boolean;
}

export class UpdateMenuDto extends CreateMenuDto {}

export class CloneMenuRequestDto {
  @ApiProperty({
    description: 'The target dates of cloned menus',
    example: ['2024-12-21', '2024-12-22'],
    type: [String],
  })
  @IsArray({ message: INVALID_TARGET_DATES })
  @ArrayNotEmpty({ message: INVALID_TARGET_DATES })
  @ArrayMaxSize(MAX_CLONE_MENU_DATES, { message: INVALID_TARGET_DATES })
  @Type(() => Date)
  @IsDate({ each: true, message: INVALID_TARGET_DATES })
  dates: Date[];

  @ApiProperty({
    description: 'Clone as template menus',
    default: false,
    required: false,
  })
  @IsOptional()
  @IsBoolean({ message: INVALID_CLONE_MENU_OPTION })
  isTemplate?: boolean;

  @ApiProperty({
    description:
      'Replace menu items of the existing menu at target dates instead of rejecting',
    default: false,
    required: false,
  })
  @IsOptional()
  @IsBoolean({ message: INVALID_CLONE_MENU_OPTION })
  overwrite?: boolean;
}

export class CopyMenuItemsRequestDto {
  @ApiProperty({
    description: 'The slug of the menu to copy menu items from',
    example: 'menu-slug',
  })
  @IsNotEmpty({ message: INVALID_SOURCE_MENU_SLUG })
  @IsString({ message: INVALID_SOURCE_MENU_SLUG })
  sourceMenuSlug: string;
}

export class GetAllMenuQueryRequestDto extends BaseQueryDto {
  @AutoMap()
  @ApiProperty({ required: false, description: 'The branch slug' })
  @IsOptional()
  branch?: string;

  @AutoMap()
  @ApiProperty({
    description: 'Is template menu',
    required: false,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null) return undefined; // Preserve `undefined`
    return value === 'true' || value === true; // Transform 'true' to `true` and others to `false`
  })
  isTemplate: boolean;
}

export class GetMenuRequestDto extends BaseQueryDto {
  @AutoMap()
  @ApiProperty({ required: false })
  @IsOptional()
  slug?: string;

  @AutoMap()
  @ApiProperty({ example: '2024-11-20' })
  @Type(() => Date)
  @IsOptional()
  date?: Date;

  @AutoMap()
  @ApiProperty({ required: false })
  @IsOptional()
  branch?: string;

  @AutoMap()
  @ApiProperty({ required: false })
  @IsOptional()
  productName?: string;

  @AutoMap()
  @ApiProperty({ required: false })
  @IsOptional()
  catalog?: string;

  @AutoMap()
  @ApiProperty({ required: false })
  @Transform(({ value }) => parseInt(value))
  @IsOptional()
  minPrice?: number;

  @AutoMap()
  @ApiProperty({ required: false })
  @IsOptional()
  @Transform(({ value }) => parseInt(value))
  maxPrice?: number;

  @AutoMap()
  @ApiProperty({
    required: false,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null) return undefined; // Preserve `undefined`
    return value === 'true'; // Transform 'true' to `true` and others to `false`
  })
  promotion?: boolean;

  @AutoMap()
  @ApiProperty({
    required: false,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null) return undefined; // Preserve `undefined`
    return value === 'true'; // Transform 'true' to `true` and others to `false`
  })
  isNewProduct?: boolean;

  @AutoMap()
  @ApiProperty({
    required: false,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null) return undefined; // Preserve `undefined`
    return value === 'true'; // Transform 'true' to `true` and others to `false`
  })
  isTopSell?: boolean;

  @AutoMap()
  @ApiProperty({
    required: false,
  })
  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null) return undefined; // Preserve `undefined`
    return value === 'true'; // Transform 'true' to `true` and others to `false`
  })
  isSortTopSell?: boolean;

  @AutoMap()
  @ApiProperty({
    description: 'The option has paging or not',
    example: true,
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => {
    if (value === undefined || value === null) return true; // Default true
    return value === 'true'; // Transform 'true' to `true` and others to `false`
  })
  hasPaging?: boolean;
}

export class BulkMenuItemsRequestDto {
  @ApiProperty({
    description: 'The slugs of menu items, all must belong to the menu',
    example: ['menu-item-slug-1', 'menu-item-slug-2'],
    type: [String],
  })
  @IsArray({ message: INVALID_MENU_ITEM_SLUGS })
  @ArrayNotEmpty({ message: INVALID_MENU_ITEM_SLUGS })
  @ArrayMaxSize(MAX_BULK_MENU_ITEMS, { message: INVALID_MENU_ITEM_SLUGS })
  @IsString({ each: true, message: INVALID_MENU_ITEM_SLUGS })
  @IsNotEmpty({ each: true, message: INVALID_MENU_ITEM_SLUGS })
  menuItemSlugs: string[];
}

export class BulkLockMenuItemsRequestDto extends BulkMenuItemsRequestDto {
  @ApiProperty({
    description: 'Lock (true) or unlock (false) the menu items',
    example: true,
  })
  @IsBoolean({ message: INVALID_MENU_ITEM_LOCK_STATUS })
  isLocked: boolean;
}

export class MenuResponseDto {
  @AutoMap()
  @ApiProperty()
  date: string;

  @AutoMap(() => MenuItemResponseDto)
  @ApiProperty()
  menuItems: MenuItemResponseDto[];

  @AutoMap()
  @ApiProperty()
  dayIndex: number;

  @AutoMap()
  @ApiProperty()
  isTemplate: boolean;

  @AutoMap(() => BranchResponseDto)
  @ApiProperty({ type: () => BranchResponseDto })
  branch: BranchResponseDto;
}
