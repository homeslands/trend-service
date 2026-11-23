import { AutoMap } from '@automapper/classes';
import { ApiProperty } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
} from 'class-validator';
import { BaseQueryDto } from 'src/app/base.dto';
import { ProductResponseDto } from 'src/product/product.dto';
import { PromotionResponseDto } from 'src/promotion/promotion.dto';
import { MAX_BULK_MENU_ITEMS } from './menu-item.constants';
import {
  INVALID_MENU_ITEM_LOCK_STATUS,
  INVALID_MENU_ITEM_SLUGS,
  INVALID_MENU_SLUG,
} from './menu-item.validation';

export class BulkMenuItemsRequestDto {
  @ApiProperty({ description: 'The slug of the menu', example: 'menu-slug' })
  @IsNotEmpty({ message: INVALID_MENU_SLUG })
  @IsString({ message: INVALID_MENU_SLUG })
  menuSlug: string;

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

export class CreateMenuItemDto {
  @AutoMap()
  @IsNotEmpty()
  @ApiProperty()
  menuSlug: string;

  @AutoMap()
  @IsNotEmpty()
  @ApiProperty()
  productSlug: string;

  @AutoMap()
  @IsNumber()
  @ApiProperty({ example: 50 })
  defaultStock: number;
}

export class GetMenuItemQueryDto extends BaseQueryDto {
  @ApiProperty()
  @AutoMap()
  menu: string;

  @AutoMap()
  @ApiProperty({ required: false })
  catalog: string;

  @AutoMap()
  @ApiProperty({ required: false })
  productName: string;

  @AutoMap()
  @ApiProperty({ required: false })
  @Transform(({ value }) => parseInt(value))
  minPrice: number;

  @AutoMap()
  @ApiProperty({ required: false })
  @Transform(({ value }) => parseInt(value))
  maxPrice: number;

  @AutoMap()
  @ApiProperty({
    description: 'The option has paging or not',
    example: true,
    required: false,
  })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => {
    if (value === undefined || value === null) return true;
    return value === 'true';
  })
  hasPaging?: boolean;
}

export class UpdateMenuItemDto {
  @AutoMap()
  @IsNumber()
  @ApiProperty({ example: 50 })
  defaultStock: number;

  @AutoMap()
  @ApiProperty({ example: true })
  @IsBoolean()
  @Type(() => Boolean)
  isResetCurrentStock: boolean;

  @AutoMap()
  @ApiProperty({ example: true })
  @IsBoolean()
  @Type(() => Boolean)
  // @Transform(({ value }) => value === 'true')
  isLocked: boolean;
}

export class MenuItemResponseDto {
  @AutoMap()
  @ApiProperty()
  defaultStock: number;

  @AutoMap()
  @ApiProperty()
  currentStock: number;

  @AutoMap()
  @ApiProperty()
  isLocked: boolean;

  // @AutoMap()
  // @ApiProperty()
  // promotionValue: number;

  @AutoMap(() => PromotionResponseDto)
  @ApiProperty()
  promotion: PromotionResponseDto;

  @AutoMap(() => ProductResponseDto)
  @ApiProperty()
  product: ProductResponseDto;
}
