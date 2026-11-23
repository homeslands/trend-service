import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  ValidationPipe,
} from '@nestjs/common';
import { MenuService } from './menu.service';
import { Public } from 'src/auth/decorator/public.decorator';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  BulkLockMenuItemsRequestDto,
  BulkMenuItemsRequestDto,
  CloneMenuRequestDto,
  CopyMenuItemsRequestDto,
  CreateMenuDto,
  GetAllMenuQueryRequestDto,
  GetMenuRequestDto,
  MenuResponseDto,
  UpdateMenuDto,
} from './menu.dto';
import { ApiResponseWithType } from 'src/app/app.decorator';
import { AppPaginatedResponseDto, AppResponseDto } from 'src/app/app.dto';
import { CurrentUserDto } from 'src/user/user.dto';
import { CurrentUser } from 'src/user/user.decorator';
import { HasRoles } from 'src/role/roles.decorator';
import { RoleEnum } from 'src/role/role.enum';
import { MenuItemResponseDto } from 'src/menu-item/menu-item.dto';

@ApiTags('Menu')
@Controller('menu')
@ApiBearerAuth()
export class MenuController {
  constructor(private menuService: MenuService) {}

  @Get()
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Retrieve all menu' })
  @ApiResponseWithType({
    status: HttpStatus.OK,
    description: 'All menus have been retrieved successfully',
    type: MenuResponseDto,
    isArray: true,
  })
  async getAllMenus(
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: GetAllMenuQueryRequestDto,
  ) {
    const result = await this.menuService.getAllMenus(query);
    return {
      message: 'All menus have been retrieved successfully',
      statusCode: HttpStatus.OK,
      timestamp: new Date().toISOString(),
      result,
    } as AppResponseDto<AppPaginatedResponseDto<MenuResponseDto>>;
  }

  @Get('specific/public')
  @Public()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Retrieve specific menu' })
  @ApiResponseWithType({
    status: HttpStatus.OK,
    description: 'The specific menu was retrieved successfully',
    type: MenuResponseDto,
  })
  async getMenuPublic(
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: GetMenuRequestDto,
  ) {
    const result = await this.menuService.getMenuPublic(query);
    return {
      message: 'The specific menu was retrieved successfully',
      statusCode: HttpStatus.OK,
      timestamp: new Date().toISOString(),
      result,
    } as AppResponseDto<AppPaginatedResponseDto<MenuResponseDto>>;
  }

  @Get('specific')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Retrieve specific menu' })
  @ApiResponseWithType({
    status: HttpStatus.OK,
    description: 'The specific menu was retrieved successfully',
    type: MenuResponseDto,
  })
  async getMenu(
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    query: GetMenuRequestDto,
    @CurrentUser(new ValidationPipe({ validateCustomDecorators: true }))
    currentUserDto: CurrentUserDto,
  ) {
    const result = await this.menuService.getMenu(query, currentUserDto);
    return {
      message: 'The specific menu was retrieved successfully',
      statusCode: HttpStatus.OK,
      timestamp: new Date().toISOString(),
      result,
    } as AppResponseDto<AppPaginatedResponseDto<MenuResponseDto>>;
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Create new menu' })
  @ApiResponseWithType({
    status: HttpStatus.CREATED,
    description: 'The new menu was created successfully',
    type: MenuResponseDto,
  })
  async createMenu(
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    requestData: CreateMenuDto,
  ) {
    const result = await this.menuService.createMenu(requestData);
    return {
      message: 'The new menu was created successfully',
      statusCode: HttpStatus.CREATED,
      timestamp: new Date().toISOString(),
      result,
    } as AppResponseDto<MenuResponseDto>;
  }

  @Post(':slug/clone')
  @HasRoles(RoleEnum.Manager, RoleEnum.Admin, RoleEnum.SuperAdmin)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Clone menu to target dates' })
  @ApiResponseWithType({
    status: HttpStatus.CREATED,
    description: 'The menu was cloned successfully',
    type: MenuResponseDto,
    isArray: true,
  })
  async cloneMenu(
    @Param('slug') slug: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    requestData: CloneMenuRequestDto,
  ) {
    const result = await this.menuService.cloneMenu(slug, requestData);
    return {
      message: 'The menu was cloned successfully',
      statusCode: HttpStatus.CREATED,
      timestamp: new Date().toISOString(),
      result,
    } as AppResponseDto<MenuResponseDto[]>;
  }

  @Post(':slug/copy-items')
  @HasRoles(RoleEnum.Manager, RoleEnum.Admin, RoleEnum.SuperAdmin)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Copy menu items from another menu' })
  @ApiResponseWithType({
    status: HttpStatus.OK,
    description: 'The menu items were copied successfully',
    type: MenuResponseDto,
  })
  async copyMenuItems(
    @Param('slug') slug: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    requestData: CopyMenuItemsRequestDto,
  ) {
    const result = await this.menuService.copyMenuItems(slug, requestData);
    return {
      message: 'The menu items were copied successfully',
      statusCode: HttpStatus.OK,
      timestamp: new Date().toISOString(),
      result,
    } as AppResponseDto<MenuResponseDto>;
  }

  @Patch(':slug/items/bulk-lock')
  @HasRoles(RoleEnum.Manager, RoleEnum.Admin, RoleEnum.SuperAdmin)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Lock or unlock many menu items of a menu' })
  @ApiResponseWithType({
    status: HttpStatus.OK,
    description: 'The menu items were updated successfully',
    type: MenuItemResponseDto,
    isArray: true,
  })
  async bulkLockMenuItems(
    @Param('slug') slug: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    requestData: BulkLockMenuItemsRequestDto,
  ) {
    const result = await this.menuService.bulkLockMenuItems(slug, requestData);
    return {
      message: 'The menu items were updated successfully',
      statusCode: HttpStatus.OK,
      timestamp: new Date().toISOString(),
      result,
    } as AppResponseDto<MenuItemResponseDto[]>;
  }

  // POST instead of DELETE: request body of DELETE is not well supported
  @Post(':slug/items/bulk-delete')
  @HasRoles(RoleEnum.Manager, RoleEnum.Admin, RoleEnum.SuperAdmin)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete many menu items of a menu' })
  @ApiResponse({
    status: HttpStatus.OK,
    description: 'The menu items were deleted successfully',
  })
  async bulkDeleteMenuItems(
    @Param('slug') slug: string,
    @Body(new ValidationPipe({ transform: true, whitelist: true }))
    requestData: BulkMenuItemsRequestDto,
  ) {
    await this.menuService.bulkDeleteMenuItems(slug, requestData);
    return {
      message: 'The menu items were deleted successfully',
      statusCode: HttpStatus.OK,
      timestamp: new Date().toISOString(),
    } as AppResponseDto<void>;
  }

  @Patch(':slug')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Update menu' })
  @ApiResponseWithType({
    status: HttpStatus.OK,
    description: 'The menu was updated successfully',
    type: MenuResponseDto,
  })
  async updateMenu(
    @Param('slug') slug: string,
    @Body(new ValidationPipe({ transform: true })) requestData: UpdateMenuDto,
  ) {
    const result = await this.menuService.updateMenu(slug, requestData);
    return {
      message: 'The new menu was updated successfully',
      statusCode: HttpStatus.OK,
      timestamp: new Date().toISOString(),
      result,
    } as AppResponseDto<MenuResponseDto>;
  }

  @Delete(':slug')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete menu' })
  @ApiResponseWithType({
    status: HttpStatus.OK,
    description: 'The menu was deleted successfully',
    type: String,
  })
  async deleteMenu(@Param('slug') slug: string) {
    const result = await this.menuService.deleteMenu(slug);
    return {
      message: 'The new menu was deleted successfully',
      statusCode: HttpStatus.OK,
      timestamp: new Date().toISOString(),
      result: `${result} menu was deleted successfully`,
    } as AppResponseDto<string>;
  }

  @Patch(':slug/restore')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Restore menu' })
  @ApiResponseWithType({
    status: HttpStatus.OK,
    description: 'The menu was restored successfully',
    type: MenuResponseDto,
  })
  async restoreMenu(@Param('slug') slug: string) {
    const result = await this.menuService.restoreMenu(slug);
    return {
      message: 'The new menu was restored successfully',
      statusCode: HttpStatus.OK,
      timestamp: new Date().toISOString(),
      result,
    } as AppResponseDto<MenuResponseDto>;
  }
}
