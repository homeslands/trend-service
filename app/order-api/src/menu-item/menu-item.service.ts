import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { MenuItem } from './menu-item.entity';
import { Between, FindOptionsWhere, Like, Repository } from 'typeorm';
import { Mapper } from '@automapper/core';
import { InjectMapper } from '@automapper/nestjs';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import {
  BulkLockMenuItemsRequestDto,
  BulkMenuItemsRequestDto,
  CreateMenuItemDto,
  GetMenuItemQueryDto,
  MenuItemResponseDto,
  UpdateMenuItemDto,
} from './menu-item.dto';
import { Menu } from 'src/menu/menu.entity';
import { Product } from 'src/product/product.entity';
import { MenuException } from 'src/menu/menu.exception';
import { MenuValidation } from 'src/menu/menu.validation';
import { ProductException } from 'src/product/product.exception';
import ProductValidation from 'src/product/product.validation';
import { MenuItemException } from './menu-item.exception';
import { MenuItemValidation } from './menu-item.validation';
import { Catalog } from 'src/catalog/catalog.entity';
import { CatalogValidation } from 'src/catalog/catalog.validation';
import { PromotionUtils } from 'src/promotion/promotion.utils';
import { ProductChefArea } from 'src/product-chef-area/product-chef-area.entity';
import * as _ from 'lodash';
import { AppPaginatedResponseDto } from 'src/app/app.dto';
import { RoleEnum } from 'src/role/role.enum';
import { CurrentUserDto } from 'src/user/user.dto';
@Injectable()
export class MenuItemService {
  constructor(
    @InjectRepository(MenuItem)
    private readonly menuItemRepository: Repository<MenuItem>,
    @InjectRepository(Menu)
    private readonly menuRepository: Repository<Menu>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    @InjectRepository(Catalog)
    private readonly catalogRepository: Repository<Catalog>,
    @InjectRepository(ProductChefArea)
    private readonly productChefAreaRepository: Repository<ProductChefArea>,
    @InjectMapper() private readonly mapper: Mapper,
    @Inject(WINSTON_MODULE_NEST_PROVIDER) private readonly logger: Logger,
    private readonly promotionUtils: PromotionUtils,
  ) {}

  /**
   * Create a menu item
   * @param {CreateMenuItemDto[]} createMenuItemDto The menu item data to be created
   * @returns {Promise<MenuItemResponseDto>} The menu item data after created
   * @throws {Error} if product or menu is not found
   */
  async bulkCreate(
    createMenuItemDto: CreateMenuItemDto[],
  ): Promise<MenuItemResponseDto[]> {
    const context = `${MenuItemService.name}.${this.bulkCreate.name}`;
    const menuItems: MenuItem[] = [];

    for (const menuItemDto of createMenuItemDto) {
      const product = await this.productRepository.findOne({
        where: { slug: menuItemDto.productSlug },
      });
      if (!product)
        throw new ProductException(ProductValidation.PRODUCT_NOT_FOUND);

      const menu = await this.menuRepository.findOne({
        where: { slug: menuItemDto.menuSlug },
        relations: ['branch'],
      });
      if (!menu) throw new MenuException(MenuValidation.MENU_NOT_FOUND);

      const productChefArea = await this.productChefAreaRepository.find({
        where: {
          product: { id: product.id },
          chefArea: { branch: { id: menu.branch.id } },
        },
      });
      if (_.isEmpty(productChefArea)) {
        this.logger.warn(
          MenuItemValidation.PRODUCT_NOT_BELONG_TO_ANY_CHEF_AREA_OF_THIS_BRANCH
            .message,
          context,
        );
        throw new MenuItemException(
          MenuItemValidation.PRODUCT_NOT_BELONG_TO_ANY_CHEF_AREA_OF_THIS_BRANCH,
        );
      }

      const date = new Date(menu.date);

      const promotion =
        await this.promotionUtils.getPromotionByProductAndBranch(
          date,
          menu.branch.id,
          product.id,
        );

      if (!product.isLimit) {
        Object.assign(menuItemDto, { defaultStock: null });
      }
      const menuItem = this.mapper.map(
        menuItemDto,
        CreateMenuItemDto,
        MenuItem,
      );
      // limit product
      Object.assign(menuItem, { product, menu, promotion });

      menuItems.push(menuItem);
    }
    await this.menuRepository.manager.transaction(async (manager) => {
      await manager.insert(MenuItem, menuItems);
    });
    this.logger.log(
      `Menu items created: ${menuItems.map((m) => m.id)}`,
      context,
    );

    return this.mapper.mapArray(menuItems, MenuItem, MenuItemResponseDto);
  }

  /**
   * Create a menu item
   * @param {CreateMenuItemDto} createMenuItemDto The menu item data to be created
   * @returns {Promise<MenuItemResponseDto>} The menu item data after created
   * @throws {Error} if product or menu is not found
   */
  async create(
    createMenuItemDto: CreateMenuItemDto,
  ): Promise<MenuItemResponseDto> {
    const context = `${MenuItemService.name}.${this.create.name}`;
    const product = await this.productRepository.findOne({
      where: { slug: createMenuItemDto.productSlug },
    });
    if (!product)
      throw new ProductException(ProductValidation.PRODUCT_NOT_FOUND);

    const menu = await this.menuRepository.findOne({
      where: { slug: createMenuItemDto.menuSlug },
      relations: ['branch'],
    });
    if (!menu) throw new MenuException(MenuValidation.MENU_NOT_FOUND);

    const existedMenuItem = await this.menuItemRepository.findOne({
      where: {
        product: { id: product.id },
        menu: { id: menu.id },
      },
    });
    if (existedMenuItem)
      throw new MenuItemException(MenuItemValidation.MENU_ITEM_EXIST);

    // check product is belong to branch or not
    const productChefArea = await this.productChefAreaRepository.find({
      where: {
        product: { id: product.id },
        chefArea: { branch: { id: menu.branch.id } },
      },
    });
    if (_.isEmpty(productChefArea)) {
      this.logger.warn(
        MenuItemValidation.PRODUCT_NOT_BELONG_TO_ANY_CHEF_AREA_OF_THIS_BRANCH
          .message,
        context,
      );
      throw new MenuItemException(
        MenuItemValidation.PRODUCT_NOT_BELONG_TO_ANY_CHEF_AREA_OF_THIS_BRANCH,
      );
    }

    const date = new Date(menu.date);
    const promotion = await this.promotionUtils.getPromotionByProductAndBranch(
      date,
      menu.branch.id,
      product.id,
    );

    if (!product.isLimit) {
      Object.assign(createMenuItemDto, { defaultStock: null });
    }

    // mapper include assign currentStock = defaultStock
    const menuItem = this.mapper.map(
      createMenuItemDto,
      CreateMenuItemDto,
      MenuItem,
    );
    // limit product
    Object.assign(menuItem, { product, menu, promotion });

    this.menuItemRepository.create(menuItem);
    const createdMenuItem = await this.menuItemRepository.save(menuItem);
    this.logger.log(`Menu item created: ${createdMenuItem.id}`, context);

    return this.mapper.map(createdMenuItem, MenuItem, MenuItemResponseDto);
  }

  /**
   * Retrieve all menu items (staff, manager, admin, super admin can access)
   * @returns {Promise<AppPaginatedResponseDto<MenuItemResponseDto>>} The paginated menu items data
   */
  async findAll(
    query: GetMenuItemQueryDto,
    currentUserDto: CurrentUserDto,
  ): Promise<AppPaginatedResponseDto<MenuItemResponseDto>> {
    // for public user, customer, only show non-gift products
    const hideRestrictedProducts =
      !currentUserDto.scope || currentUserDto.scope?.role === RoleEnum.Customer;
    return this.findAllMenuItems(query, hideRestrictedProducts);
  }

  /**
   * Retrieve all menu items public
   * @returns {Promise<AppPaginatedResponseDto<MenuItemResponseDto>>} The paginated menu items data
   */
  async findAllPublic(
    query: GetMenuItemQueryDto,
  ): Promise<AppPaginatedResponseDto<MenuItemResponseDto>> {
    return this.findAllMenuItems(query, true);
  }

  private async findAllMenuItems(
    query: GetMenuItemQueryDto,
    hideRestrictedProducts: boolean,
  ): Promise<AppPaginatedResponseDto<MenuItemResponseDto>> {
    const context = `${MenuItemService.name}.${this.findAllMenuItems.name}`;

    const findOptionsWhere: FindOptionsWhere<MenuItem> = {};

    if (query.menu) {
      const menu = await this.menuRepository.findOne({
        where: {
          slug: query.menu,
        },
      });
      if (!menu) {
        this.logger.error(`Menu is not found`, null, context);
        throw new MenuException(MenuValidation.MENU_NOT_FOUND);
      }
      findOptionsWhere.menu = {
        id: menu.id,
      };
    }

    if (query.catalog) {
      const catalog = await this.catalogRepository.findOne({
        where: {
          slug: query.catalog,
        },
      });
      if (!catalog) {
        this.logger.error(`Catalog is not found`, null, context);
        throw new MenuException(CatalogValidation.CATALOG_NOT_FOUND);
      }
      findOptionsWhere.product = {
        catalog: {
          id: catalog.id,
        },
      };
    }

    if (query.productName) {
      findOptionsWhere.product = {
        name: Like(`%${query.productName}%`),
      };
    }

    if (query.minPrice && query.maxPrice) {
      findOptionsWhere.product = {
        variants: {
          price: Between(query.minPrice, query.maxPrice),
        },
      };
    }

    if (hideRestrictedProducts) {
      findOptionsWhere.product = {
        ...(findOptionsWhere.product as FindOptionsWhere<Product>),
        isGift: false,
        isCustomPrice: false,
      };
    }

    const [menuItems, total] = await this.menuItemRepository.findAndCount({
      where: findOptionsWhere,
      order: {
        product: {
          catalog: {
            name: 'ASC',
          },
          variants: {
            price: 'ASC',
          },
        },
        createdAt: 'DESC',
      },
      relations: ['product.catalog', 'product.variants.size', 'promotion'],
      skip: query.hasPaging ? (query.page - 1) * query.size : undefined,
      take: query.hasPaging ? query.size : undefined,
    });

    // Calculate paging metadata
    const page = query.hasPaging ? query.page : 1;
    const pageSize = query.hasPaging ? query.size : total;
    const totalPages = pageSize > 0 ? Math.ceil(total / pageSize) : 0;
    const hasNext = page < totalPages;
    const hasPrevious = page > 1;

    return {
      hasNext,
      hasPrevios: hasPrevious,
      items: this.mapper.mapArray(menuItems, MenuItem, MenuItemResponseDto),
      total,
      page,
      pageSize,
      totalPages,
    } as AppPaginatedResponseDto<MenuItemResponseDto>;
  }

  /**
   * Retrieve specific menu item
   * @param {string} slug
   * @returns {Promise<MenuItemResponseDto>} The menu item data
   */
  async findOne(slug: string): Promise<MenuItemResponseDto> {
    const menuItem = await this.menuItemRepository.findOne({
      where: { slug },
      relations: ['product.catalog', 'product.variants.size', 'promotion'],
      order: {
        product: {
          variants: {
            price: 'ASC',
          },
        },
      },
    });
    if (!menuItem)
      throw new MenuItemException(MenuItemValidation.MENU_ITEM_NOT_FOUND);
    return this.mapper.map(menuItem, MenuItem, MenuItemResponseDto);
  }

  async update(slug: string, updateMenuItemDto: UpdateMenuItemDto) {
    const context = `${MenuItemService.name}.${this.update.name}`;

    const menuItem = await this.menuItemRepository.findOne({
      where: { slug },
      relations: ['product', 'menu.branch'],
    });
    if (!menuItem)
      throw new MenuItemException(MenuItemValidation.MENU_ITEM_NOT_FOUND);

    if (!menuItem.menu) {
      this.logger.warn(MenuValidation.MENU_NOT_FOUND.message, context);
      throw new MenuException(MenuValidation.MENU_NOT_FOUND);
    }

    if (!menuItem.product) {
      this.logger.warn(ProductValidation.PRODUCT_NOT_FOUND.message, context);
      throw new ProductException(ProductValidation.PRODUCT_NOT_FOUND);
    }
    if (!menuItem.product.isLimit) {
      Object.assign(menuItem, {
        isLocked: updateMenuItemDto.isLocked,
        defaultStock: null,
        currentStock: null,
      } as MenuItem);
    } else {
      if (updateMenuItemDto.isResetCurrentStock) {
        Object.assign(menuItem, {
          isLocked: updateMenuItemDto.isLocked,
          defaultStock: updateMenuItemDto.defaultStock,
          currentStock: updateMenuItemDto.defaultStock,
        } as MenuItem);
      } else {
        if (menuItem.currentStock > updateMenuItemDto.defaultStock) {
          this.logger.warn(
            MenuItemValidation
              .UPDATE_CURRENT_STOCK_MUST_LARGER_OR_EQUAL_EXISTED_CURRENT_STOCK
              .message,
            context,
          );
          throw new MenuItemException(
            MenuItemValidation.UPDATE_CURRENT_STOCK_MUST_LARGER_OR_EQUAL_EXISTED_CURRENT_STOCK,
          );
        }

        Object.assign(menuItem, {
          isLocked: updateMenuItemDto.isLocked,
          currentStock:
            menuItem.currentStock +
            (updateMenuItemDto.defaultStock - menuItem.defaultStock),
          defaultStock: updateMenuItemDto.defaultStock,
        } as MenuItem);
      }
    }

    // limit product

    await this.menuItemRepository.manager.transaction(async (manager) => {
      try {
        await manager.save(menuItem);
        this.logger.log(
          `Menu item ${menuItem.slug} updated successfully`,
          context,
        );
      } catch (error) {
        this.logger.error(
          `Error when updating menu item: ${error.message}`,
          null,
          context,
        );
        throw new MenuItemException(
          MenuItemValidation.UPDATE_MENU_ITEM_ERROR,
          error.message,
        );
      }
    });
    this.logger.log(`Menu item updated: ${menuItem.id}`, context);

    return this.mapper.map(menuItem, MenuItem, MenuItemResponseDto);
  }

  async remove(slug: string) {
    const context = `${MenuItemService.name}.${this.remove.name}`;

    const menuItem = await this.menuItemRepository.findOne({
      where: { slug },
    });
    if (!menuItem)
      throw new MenuItemException(MenuItemValidation.MENU_ITEM_NOT_FOUND);

    await this.menuItemRepository.remove(menuItem);
    this.logger.log(`Menu item removed: ${menuItem.id}`, context);

    return menuItem;
  }

  /**
   * Lock or unlock many menu items of a menu at once.
   * All or nothing: every slug must be a menu item of the menu.
   *
   * @param {BulkLockMenuItemsRequestDto} requestData Menu slug, menu item slugs and the lock status
   * @returns {Promise<MenuItemResponseDto[]>} The menu items after updated
   * @throws {MenuException} Menu not found
   * @throws {MenuItemException} Menu items not in the menu or saving failed
   */
  async bulkLock(
    requestData: BulkLockMenuItemsRequestDto,
  ): Promise<MenuItemResponseDto[]> {
    const context = `${MenuItemService.name}.${this.bulkLock.name}`;

    const menuItems = await this.findMenuItemsInMenu(requestData, context);
    menuItems.forEach((item) => (item.isLocked = requestData.isLocked));

    let savedItems: MenuItem[];
    try {
      // Saving many entities runs in one transaction
      savedItems = await this.menuItemRepository.save(menuItems);
    } catch (error) {
      this.logger.error(
        `Error locking menu items: ${error.message}`,
        error.stack,
        context,
      );
      throw new MenuItemException(MenuItemValidation.LOCK_MENU_ITEMS_FAILED);
    }
    this.logger.log(
      `${menuItems.length} menu items of menu ${requestData.menuSlug} ${requestData.isLocked ? 'locked' : 'unlocked'}`,
      context,
    );

    return this.mapper.mapArray(savedItems, MenuItem, MenuItemResponseDto);
  }

  /**
   * Delete many menu items of a menu at once (hard delete, same as removing one menu item).
   * All or nothing: every slug must be a menu item of the menu.
   *
   * @param {BulkMenuItemsRequestDto} requestData Menu slug and menu item slugs
   * @throws {MenuException} Menu not found
   * @throws {MenuItemException} Menu items not in the menu or deleting failed
   */
  async bulkRemove(requestData: BulkMenuItemsRequestDto): Promise<void> {
    const context = `${MenuItemService.name}.${this.bulkRemove.name}`;

    const menuItems = await this.findMenuItemsInMenu(requestData, context);

    try {
      // Removing many entities runs in one transaction
      await this.menuItemRepository.remove(menuItems);
    } catch (error) {
      this.logger.error(
        `Error deleting menu items: ${error.message}`,
        error.stack,
        context,
      );
      throw new MenuItemException(MenuItemValidation.DELETE_MENU_ITEMS_FAILED);
    }
    this.logger.log(
      `${menuItems.length} menu items of menu ${requestData.menuSlug} deleted`,
      context,
    );
  }

  /**
   * Find menu items of a menu by slugs, duplicated slugs are counted once
   * @throws {MenuException} Menu not found
   * @throws {MenuItemException} Some slugs are not menu items of the menu
   */
  private async findMenuItemsInMenu(
    requestData: BulkMenuItemsRequestDto,
    context: string,
  ): Promise<MenuItem[]> {
    const menu = await this.menuRepository.findOne({
      where: { slug: requestData.menuSlug },
      relations: ['menuItems.product', 'menuItems.promotion'],
    });
    if (!menu) {
      this.logger.warn(`Menu ${requestData.menuSlug} not found`, context);
      throw new MenuException(MenuValidation.MENU_NOT_FOUND);
    }

    const menuItemBySlug = new Map(
      (menu.menuItems ?? []).map((item) => [item.slug, item]),
    );
    const uniqueSlugs = _.uniq(requestData.menuItemSlugs);
    const missingSlugs = uniqueSlugs.filter(
      (slug) => !menuItemBySlug.has(slug),
    );
    if (!_.isEmpty(missingSlugs)) {
      const message = `${MenuItemValidation.MENU_ITEMS_NOT_IN_MENU.message}: ${missingSlugs.join(', ')}`;
      this.logger.warn(`${message} (menu ${requestData.menuSlug})`, context);
      throw new MenuItemException(
        MenuItemValidation.MENU_ITEMS_NOT_IN_MENU,
        message,
      );
    }

    return uniqueSlugs.map((slug) => menuItemBySlug.get(slug));
  }
}
