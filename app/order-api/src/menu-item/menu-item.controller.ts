import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  ValidationPipe,
  HttpStatus,
  HttpCode,
  ParseArrayPipe,
  Query,
} from '@nestjs/common';
import { MenuItemService } from './menu-item.service';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import {
  BulkLockMenuItemsRequestDto,
  BulkMenuItemsRequestDto,
  CreateMenuItemDto,
  GetMenuItemQueryDto,
  MenuItemResponseDto,
  UpdateMenuItemDto,
} from './menu-item.dto';
import { ApiResponseWithType } from 'src/app/app.decorator';
import { AppPaginatedResponseDto, AppResponseDto } from 'src/app/app.dto';
import { Public } from 'src/auth/decorator/public.decorator';
import { CurrentUser } from 'src/user/user.decorator';
import { CurrentUserDto } from 'src/user/user.dto';
import { HasRoles } from 'src/role/roles.decorator';
import { RoleEnum } from 'src/role/role.enum';

@Controller('menu-item')
@ApiTags('Menu Item')
@ApiBearerAuth()
export class MenuItemController {
  constructor(private readonly menuItemService: MenuItemService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create menu item' })
  @ApiUnauthorizedResponse({ description: 'Invalid credentials' })
  @ApiResponseWithType({
    type: MenuItemResponseDto,
    description: 'Menu item created successfully',
  })
  async create(
    @Body(new ValidationPipe({ transform: true }))
    createMenuItemDto: CreateMenuItemDto,
  ) {
    const result = await this.menuItemService.create(createMenuItemDto);
    return {
      message: 'Menu item created successfully',
      statusCode: HttpStatus.CREATED,
      timestamp: new Date().toISOString(),
      result,
    } as AppResponseDto<MenuItemResponseDto>;
  }

  @Post('/bulk')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create multiple menu items' })
  @ApiUnauthorizedResponse({ description: 'Invalid credentials' })
  @ApiBody({
    description: 'Array of menu items to be created',
    type: [CreateMenuItemDto],
  })
  @ApiResponseWithType({
    type: MenuItemResponseDto,
    isArray: true,
    description: 'Menu items created successfully',
  })
  async bulkCreate(
    @Body(new ParseArrayPipe({ items: CreateMenuItemDto }))
    createMenuItemDto: CreateMenuItemDto[],
  ) {
    const result = await this.menuItemService.bulkCreate(createMenuItemDto);
    return {
      message: 'Menu items created successfully',
      statusCode: HttpStatus.CREATED,
      timestamp: new Date().toISOString(),
      result,
    } as AppResponseDto<MenuItemResponseDto[]>;
  }

  // Bulk routes must be declared before ':slug' routes
  @Patch('bulk/lock')
  @HasRoles(
    RoleEnum.Staff,
    RoleEnum.Waiter,
    RoleEnum.Manager,
    RoleEnum.Admin,
    RoleEnum.SuperAdmin,
  )
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Lock or unlock many menu items of a menu' })
  @ApiResponseWithType({
    type: MenuItemResponseDto,
    isArray: true,
    description: 'Menu items updated successfully',
  })
  async bulkLock(
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    requestData: BulkLockMenuItemsRequestDto,
  ) {
    const result = await this.menuItemService.bulkLock(requestData);
    return {
      message: 'Menu items updated successfully',
      statusCode: HttpStatus.OK,
      timestamp: new Date().toISOString(),
      result,
    } as AppResponseDto<MenuItemResponseDto[]>;
  }

  @Delete('bulk')
  @HasRoles(
    RoleEnum.Staff,
    RoleEnum.Waiter,
    RoleEnum.Manager,
    RoleEnum.Admin,
    RoleEnum.SuperAdmin,
  )
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete many menu items of a menu' })
  @ApiBody({ type: BulkMenuItemsRequestDto })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Menu items deleted successfully',
  })
  async bulkRemove(
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    requestData: BulkMenuItemsRequestDto,
  ) {
    await this.menuItemService.bulkRemove(requestData);
    return {
      message: 'Menu items deleted successfully',
      statusCode: HttpStatus.OK,
      timestamp: new Date().toISOString(),
    } as AppResponseDto<void>;
  }

  @Get()
  @ApiOperation({ summary: 'Retrieve all menu items' })
  @ApiResponseWithType({
    type: MenuItemResponseDto,
    isArray: true,
    description: 'Retrieve all menu items',
  })
  async findAll(
    @Query(new ValidationPipe({ transform: true })) query: GetMenuItemQueryDto,
    @CurrentUser(new ValidationPipe({ validateCustomDecorators: true }))
    currentUserDto: CurrentUserDto,
  ) {
    const result = await this.menuItemService.findAll(query, currentUserDto);
    return {
      message: 'Retrieve all menu items successfully',
      statusCode: HttpStatus.OK,
      timestamp: new Date().toISOString(),
      result,
    } as AppResponseDto<AppPaginatedResponseDto<MenuItemResponseDto>>;
  }

  @Get('public')
  @Public()
  @ApiOperation({ summary: 'Retrieve all menu items public' })
  @ApiResponseWithType({
    type: MenuItemResponseDto,
    isArray: true,
    description: 'Retrieve all menu items',
  })
  async findAllPublic(
    @Query(new ValidationPipe({ transform: true })) query: GetMenuItemQueryDto,
  ) {
    const result = await this.menuItemService.findAllPublic(query);
    return {
      message: 'Retrieve all menu items successfully',
      statusCode: HttpStatus.OK,
      timestamp: new Date().toISOString(),
      result,
    } as AppResponseDto<AppPaginatedResponseDto<MenuItemResponseDto>>;
  }

  @Get(':slug')
  @ApiOperation({ summary: 'Retrieve specific menu item' })
  @ApiResponseWithType({
    type: MenuItemResponseDto,
    description: 'Retrieve specific menu item',
  })
  @Public()
  async findOne(@Param('slug') slug: string) {
    const result = await this.menuItemService.findOne(slug);
    return {
      message: 'Retrieve menu item successfully',
      statusCode: HttpStatus.OK,
      timestamp: new Date().toISOString(),
      result,
    } as AppResponseDto<MenuItemResponseDto>;
  }

  @Patch(':slug')
  @Public()
  @ApiOperation({ summary: 'Update menu item' })
  @ApiResponseWithType({
    type: MenuItemResponseDto,
    description: 'Menu item updated successfully',
  })
  @ApiUnauthorizedResponse({ description: 'Invalid credentials' })
  async update(
    @Param('slug') slug: string,
    @Body(new ValidationPipe({ transform: true }))
    updateMenuItemDto: UpdateMenuItemDto,
  ) {
    const result = await this.menuItemService.update(slug, updateMenuItemDto);
    return {
      message: 'Menu item updated successfully',
      statusCode: HttpStatus.OK,
      timestamp: new Date().toISOString(),
      result,
    } as AppResponseDto<MenuItemResponseDto>;
  }

  @Delete(':slug')
  @ApiOperation({ summary: 'Delete menu item' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'Menu item deleted successfully',
  })
  @ApiUnauthorizedResponse({ description: 'Invalid credentials' })
  async remove(@Param('slug') slug: string) {
    await this.menuItemService.remove(slug);
    return {
      message: 'Menu item deleted successfully',
      statusCode: HttpStatus.OK,
      timestamp: new Date().toISOString(),
    } as AppResponseDto<void>;
  }
}
