import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Menu } from './menu.entity';
import {
  EntityManager,
  FindOptionsWhere,
  IsNull,
  Like,
  Not,
  Repository,
} from 'typeorm';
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
import { Branch } from 'src/branch/branch.entity';
import { MenuValidation } from './menu.validation';
import { InjectMapper } from '@automapper/nestjs';
import { Mapper } from '@automapper/core';
import { MenuException } from './menu.exception';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import * as _ from 'lodash';
import { getDayIndex } from 'src/helper';
import { AppPaginatedResponseDto } from 'src/app/app.dto';
import { BranchException } from 'src/branch/branch.exception';
import { BranchValidation } from 'src/branch/branch.validation';
import { MenuUtils } from './menu.utils';
import { TransactionManagerService } from 'src/db/transaction-manager.service';
import { User } from 'src/user/user.entity';
import { RoleEnum } from 'src/role/role.enum';
import { CurrentUserDto } from 'src/user/user.dto';
import { MenuItem } from 'src/menu-item/menu-item.entity';
import { MenuItemResponseDto } from 'src/menu-item/menu-item.dto';
import { PromotionUtils } from 'src/promotion/promotion.utils';
import moment from 'moment';

/**
 * Menu items of a target menu after syncing with a source menu
 * - items: menu items to save (kept items with updated stock + new items)
 * - removedItems: menu items not in the source menu, to be removed
 */
interface MenuItemsSyncPlan {
  menu: Menu;
  items: MenuItem[];
  removedItems: MenuItem[];
}

@Injectable()
export class MenuService {
  constructor(
    @InjectRepository(Menu)
    private readonly menuRepository: Repository<Menu>,
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
    @InjectRepository(Branch)
    private readonly branchRepository: Repository<Branch>,
    @InjectMapper() private readonly mapper: Mapper,
    @Inject(WINSTON_MODULE_NEST_PROVIDER) private readonly logger: Logger,
    private readonly menuUtils: MenuUtils,
    private readonly transactionManagerService: TransactionManagerService,
    private readonly promotionUtils: PromotionUtils,
  ) {}

  /**
   *
   * @param {string} slug
   * @returns {Promise<MenuResponseDto>} New menu created successfully
   * @throws {MenuException} Menu not found
   */
  async restoreMenu(slug: string): Promise<MenuResponseDto> {
    const context = `${MenuService.name}.${this.restoreMenu.name}`;
    const menu = await this.menuRepository.findOne({
      where: { slug },
      relations: ['branch'],
      withDeleted: true,
    });
    if (!menu) {
      this.logger.warn(`Menu ${slug} not found`, context);
      throw new MenuException(MenuValidation.MENU_NOT_FOUND);
    }

    const restored = await this.transactionManagerService.execute<Menu>(
      async (manager) => {
        // The date (or day of week for template) may be used by another menu after this menu was deleted
        if (menu.branch?.id) {
          await this.lockBranch(manager, menu.branch.id);
          await this.validateMenuSlotAvailable(
            manager,
            menu.branch.id,
            menu.date,
            menu.isTemplate,
            menu.id,
            context,
          );
        }
        return manager.recover(menu);
      },
      (result) => {
        this.logger.log(`Menu ${result.slug} restored`, context);
      },
      (error) => {
        if (error instanceof MenuException) throw error;
        this.logger.error(
          `Error restoring menu: ${error.message}`,
          error.stack,
          context,
        );
        throw new MenuException(MenuValidation.RESTORE_MENU_FAILED);
      },
    );

    return this.mapper.map(restored, Menu, MenuResponseDto);
  }

  /**
   * Handles retrieve specific menu public
   *
   * This method retrieves a specific menu based on the query
   *
   * @param {GetMenuRequestDto} query
   * @returns {Promise<AppPaginatedResponseDto<MenuResponseDto>>} The specific menu was retrieved with paginated menu items
   * @throws {MenuException} Menu not found
   */
  async getMenuPublic(
    query: GetMenuRequestDto,
  ): Promise<AppPaginatedResponseDto<MenuResponseDto>> {
    const context = `${MenuService.name}.${this.getMenuPublic.name}`;

    if (_.isEmpty(query)) {
      this.logger.warn(`Query is empty`, context);
      throw new MenuException(MenuValidation.MENU_NOT_FOUND);
    }

    if (query.date && !query.branch) {
      this.logger.warn(`Branch slug is required`, context);
      throw new BranchException(
        BranchValidation.INVALID_BRANCH_SLUG,
        BranchValidation.BRANCH_NOT_FOUND.message,
      );
    }
    if (query.branch && !query.date) {
      this.logger.warn(`Date is required`, context);
      throw new MenuException(MenuValidation.INVALID_DATE);
    }

    const findOptionsWhere: FindOptionsWhere<Menu> = {
      date: query.date,
      branch: { slug: query.branch },
      slug: query.slug,
    };

    if (query.productName)
      findOptionsWhere.menuItems = {
        product: {
          name: Like(`%${query.productName}%`),
        },
      };

    if (query.catalog) {
      findOptionsWhere.menuItems = {
        product: {
          catalog: {
            slug: query.catalog,
          },
        },
      };
    }

    if (query.catalog && query.productName) {
      findOptionsWhere.menuItems = {
        product: {
          catalog: { slug: query.catalog },
          name: Like(`%${query.productName}%`),
        },
      };
    }

    if (_.isBoolean(query.promotion)) {
      findOptionsWhere.menuItems = {
        promotion: query.promotion ? Not(IsNull()) : IsNull(),
      };
    }

    const menu = await this.menuUtils.getMenu({
      where: findOptionsWhere,
      relations: [
        'menuItems.product.variants.size',
        'menuItems.product.catalog',
        'menuItems.promotion',
        'branch',
      ],
      order: {
        menuItems: {
          product: {
            catalog: {
              name: 'ASC',
            },
            variants: {
              price: 'ASC',
            },
          },
        },
      },
    });

    if (_.isBoolean(query.isNewProduct)) {
      if (query.isNewProduct) {
        menu.menuItems = menu.menuItems.filter((item) => item.product.isNew);
      } else {
        menu.menuItems = menu.menuItems.filter((item) => !item.product.isNew);
      }
    }

    if (_.isBoolean(query.isTopSell)) {
      if (query.isTopSell) {
        menu.menuItems = menu.menuItems.filter(
          (item) => item.product.isTopSell,
        );
      } else {
        menu.menuItems = menu.menuItems.filter(
          (item) => !item.product.isTopSell,
        );
      }
    }

    if (_.isBoolean(query.isSortTopSell)) {
      if (query.isSortTopSell) {
        menu.menuItems = menu.menuItems.sort((a, b) => {
          return (
            b.product?.saleQuantityHistory - a.product?.saleQuantityHistory
          );
        });
      }
    }

    if (_.isNumber(query.minPrice) && _.isNumber(query.maxPrice)) {
      menu.menuItems = menu.menuItems.filter((item) => {
        return item.product.variants.some((variant) => {
          return (
            variant.price >= query.minPrice && variant.price <= query.maxPrice
          );
        });
      });
    }

    // for get public menu, not show gift product
    menu.menuItems = menu.menuItems.filter(
      (item) =>
        item.product.isGift === false && item.product.isCustomPrice === false,
    );

    // Paginate menu items after all in-memory filters
    const total = menu.menuItems.length;
    const page = query.hasPaging ? query.page : 1;
    const pageSize = query.hasPaging ? query.size : total;
    const totalPages = pageSize > 0 ? Math.ceil(total / pageSize) : 0;
    const hasNext = page < totalPages;
    const hasPrevious = page > 1;

    if (query.hasPaging) {
      menu.menuItems = menu.menuItems.slice(
        (page - 1) * pageSize,
        page * pageSize,
      );
    }

    return {
      hasNext,
      hasPrevios: hasPrevious,
      items: [this.mapper.map(menu, Menu, MenuResponseDto)],
      total,
      page,
      pageSize,
      totalPages,
    } as AppPaginatedResponseDto<MenuResponseDto>;
  }

  /**
   * Handles retrieve specific menu private (staff, manager, admin, super admin can access)
   *
   * This method retrieves a specific menu based on the query
   *
   * @param {GetMenuRequestDto} query
   * @returns {Promise<AppPaginatedResponseDto<MenuResponseDto>>} The specific menu was retrieved with paginated menu items
   * @throws {MenuException} Menu not found
   */
  async getMenu(
    query: GetMenuRequestDto,
    currentUserDto: CurrentUserDto,
  ): Promise<AppPaginatedResponseDto<MenuResponseDto>> {
    const context = `${MenuService.name}.${this.getMenu.name}`;

    if (_.isEmpty(query)) {
      this.logger.warn(`Query is empty`, context);
      throw new MenuException(MenuValidation.MENU_NOT_FOUND);
    }

    if (query.date && !query.branch) {
      this.logger.warn(`Branch slug is required`, context);
      throw new BranchException(
        BranchValidation.INVALID_BRANCH_SLUG,
        BranchValidation.BRANCH_NOT_FOUND.message,
      );
    }
    if (query.branch && !query.date) {
      this.logger.warn(`Date is required`, context);
      throw new MenuException(MenuValidation.INVALID_DATE);
    }

    const findOptionsWhere: FindOptionsWhere<Menu> = {
      date: query.date,
      branch: { slug: query.branch },
      slug: query.slug,
    };

    if (query.productName)
      findOptionsWhere.menuItems = {
        product: {
          name: Like(`%${query.productName}%`),
        },
      };

    if (query.catalog) {
      findOptionsWhere.menuItems = {
        product: {
          catalog: {
            slug: query.catalog,
          },
        },
      };
    }

    if (query.catalog && query.productName) {
      findOptionsWhere.menuItems = {
        product: {
          catalog: { slug: query.catalog },
          name: Like(`%${query.productName}%`),
        },
      };
    }

    if (_.isBoolean(query.promotion)) {
      findOptionsWhere.menuItems = {
        promotion: query.promotion ? Not(IsNull()) : IsNull(),
      };
    }

    const menu = await this.menuUtils.getMenu({
      where: findOptionsWhere,
      relations: [
        'menuItems.product.variants.size',
        'menuItems.product.catalog',
        'menuItems.promotion',
        'branch',
      ],
      order: {
        menuItems: {
          product: {
            catalog: {
              name: 'ASC',
            },
            variants: {
              price: 'ASC',
            },
          },
        },
      },
    });

    if (_.isBoolean(query.isNewProduct)) {
      if (query.isNewProduct) {
        menu.menuItems = menu.menuItems.filter((item) => item.product.isNew);
      } else {
        menu.menuItems = menu.menuItems.filter((item) => !item.product.isNew);
      }
    }

    if (_.isBoolean(query.isTopSell)) {
      if (query.isTopSell) {
        menu.menuItems = menu.menuItems.filter(
          (item) => item.product.isTopSell,
        );
      } else {
        menu.menuItems = menu.menuItems.filter(
          (item) => !item.product.isTopSell,
        );
      }
    }

    if (_.isBoolean(query.isSortTopSell)) {
      if (query.isSortTopSell) {
        menu.menuItems = menu.menuItems.sort((a, b) => {
          return (
            b.product?.saleQuantityHistory - a.product?.saleQuantityHistory
          );
        });
      }
    }

    if (_.isNumber(query.minPrice) && _.isNumber(query.maxPrice)) {
      menu.menuItems = menu.menuItems.filter((item) => {
        return item.product.variants.some((variant) => {
          return (
            variant.price >= query.minPrice && variant.price <= query.maxPrice
          );
        });
      });
    }

    // for public user, customer, only show non-gift products
    if (
      !currentUserDto.scope ||
      currentUserDto.scope?.role === RoleEnum.Customer
    ) {
      menu.menuItems = menu.menuItems.filter(
        (item) =>
          item.product.isGift === false && item.product.isCustomPrice === false,
      );
    }

    // Paginate menu items after all in-memory filters
    const total = menu.menuItems.length;
    const page = query.hasPaging ? query.page : 1;
    const pageSize = query.hasPaging ? query.size : total;
    const totalPages = pageSize > 0 ? Math.ceil(total / pageSize) : 0;
    const hasNext = page < totalPages;
    const hasPrevious = page > 1;

    if (query.hasPaging) {
      menu.menuItems = menu.menuItems.slice(
        (page - 1) * pageSize,
        page * pageSize,
      );
    }

    return {
      hasNext,
      hasPrevios: hasPrevious,
      items: [this.mapper.map(menu, Menu, MenuResponseDto)],
      total,
      page,
      pageSize,
      totalPages,
    } as AppPaginatedResponseDto<MenuResponseDto>;
  }

  /**
   * @param {string} slug
   * @returns {Promise<boolean>} Menu soft deleted successfully if return true
   * @throws {MenuException} Menu not found
   */
  async deleteMenu(slug: string): Promise<number> {
    const menu = await this.menuRepository.findOne({ where: { slug } });
    if (!menu) throw new MenuException(MenuValidation.MENU_NOT_FOUND);
    const deleted = await this.menuRepository.softDelete(menu.id);
    return deleted.affected;
  }

  /**
   * @param {string} slug
   * @param {UpdateMenuDto} requestData
   * @returns {Promise<MenuResponseDto>} Menu updated successfully
   * @throws {MenuException} Invalid branch slug
   */
  async updateMenu(
    slug: string,
    requestData: UpdateMenuDto,
  ): Promise<MenuResponseDto> {
    const context = `${MenuService.name}.${this.updateMenu.name}`;
    const menu = await this.menuRepository.findOne({
      where: { slug },
      relations: ['branch'],
    });
    if (!menu) {
      this.logger.error(`Menu ${slug} not found`, null, context);
      throw new MenuException(MenuValidation.MENU_NOT_FOUND);
    }

    const branch = await this.branchRepository.findOne({
      where: { slug: requestData.branchSlug },
    });
    if (!branch) {
      this.logger.error(
        `Branch ${requestData.branchSlug} not found`,
        null,
        context,
      );
      throw new BranchException(BranchValidation.INVALID_BRANCH_SLUG);
    }

    const isTemplate = requestData.isTemplate ?? menu.isTemplate;
    Object.assign(menu, {
      ...requestData,
      isTemplate,
      branch,
      // Day index is only set on insert, keep it in sync when the date changes
      dayIndex: getDayIndex(requestData.date),
    });
    const updatedMenu = await this.transactionManagerService.execute<Menu>(
      async (manager) => {
        // Each branch has only one menu per date and one template menu per day of week
        await this.lockBranch(manager, branch.id);
        await this.validateMenuSlotAvailable(
          manager,
          branch.id,
          requestData.date,
          isTemplate,
          menu.id,
          context,
        );

        const updatedMenu = await manager.save(menu);
        this.logger.log(`Menu ${slug} updated`, context);
        return updatedMenu;
      },
      (result) => {
        this.logger.log(`Menu ${result.date} updated`, context);
      },
      (error) => {
        if (error instanceof MenuException) throw error;
        this.logger.error(
          `Error updating menu: ${error.message}`,
          error.stack,
          context,
        );
        throw new MenuException(MenuValidation.UPDATE_MENU_FAILED);
      },
    );

    return this.mapper.map(updatedMenu, Menu, MenuResponseDto);
  }

  /**
   *
   * @param {CreateMenuDto} requestData
   * @returns {Promise<MenuResponseDto>} New menu created successfully
   * @throws {MenuException} Invalid branch slug
   */
  async createMenu(requestData: CreateMenuDto): Promise<MenuResponseDto> {
    const context = `${MenuService.name}.${this.createMenu.name}`;
    const branch = await this.branchRepository.findOne({
      where: { slug: requestData.branchSlug },
    });
    if (!branch) {
      this.logger.warn(`Branch ${requestData.branchSlug} not found`, context);
      throw new BranchException(BranchValidation.INVALID_BRANCH_SLUG);
    }

    const menu = this.mapper.map(requestData, CreateMenuDto, Menu);
    Object.assign(menu, { branch });

    const createdMenu = await this.transactionManagerService.execute<Menu>(
      async (manager) => {
        // Each branch has only one menu per date and one template menu per day of week
        await this.lockBranch(manager, branch.id);
        await this.validateMenuSlotAvailable(
          manager,
          branch.id,
          requestData.date,
          !!requestData.isTemplate,
          undefined,
          context,
        );

        const createdMenu = await manager.save(menu);
        this.logger.log(`New menu created: ${createdMenu.date}`, context);
        return createdMenu;
      },
      (result) => {
        this.logger.log(`New menu created: ${result.date}`, context);
      },
      (error) => {
        if (error instanceof MenuException) throw error;
        this.logger.error(
          `Error creating menu: ${error.message}`,
          error.stack,
          context,
        );
        throw new MenuException(MenuValidation.CREATE_MENU_FAILED);
      },
    );

    return this.mapper.map(createdMenu, Menu, MenuResponseDto);
  }

  /**
   *
   * @param {any} query
   * @returns {Promise<AppPaginatedResponseDto<MenuResponseDto>>} All menus retrieved successfully
   */
  async getAllMenus(
    query: GetAllMenuQueryRequestDto,
  ): Promise<AppPaginatedResponseDto<MenuResponseDto>> {
    const [menus, total] = await this.menuRepository.findAndCount({
      where: { branch: { slug: query.branch }, isTemplate: query.isTemplate },
      order: { date: 'DESC' },
      relations: [
        'menuItems.product.variants.size',
        'menuItems.promotion',
        'branch',
      ],
      skip: (query.page - 1) * query.size,
      take: query.size,
    });

    // Calculate total pages
    const totalPages = Math.ceil(total / query.size);
    // Determine hasNext and hasPrevious
    const hasNext = query.page < totalPages;
    const hasPrevious = query.page > 1;

    return {
      hasNext: hasNext,
      hasPrevios: hasPrevious,
      items: this.mapper.mapArray(menus, Menu, MenuResponseDto),
      total,
      page: query.page,
      pageSize: query.size,
      totalPages,
    } as AppPaginatedResponseDto<MenuResponseDto>;
  }

  /**
   * Clone a menu to target dates of the same branch.
   * All target dates are processed in one transaction: if one date fails, nothing is created.
   *
   * - Target date has no menu: create a new menu with menu items copied from the source menu
   * - Target date has a menu of the same type (template / not template):
   *   rejected, or its menu items are replaced by the source menu items if `overwrite` is true
   * - Target date is used by a menu of the other type: always rejected
   *
   * @param {string} slug The slug of the source menu
   * @param {CloneMenuRequestDto} requestData
   * @returns {Promise<MenuResponseDto[]>} Menus at target dates after cloned
   * @throws {MenuException} Menu not found, invalid target dates or target dates already have menu
   */
  async cloneMenu(
    slug: string,
    requestData: CloneMenuRequestDto,
  ): Promise<MenuResponseDto[]> {
    const context = `${MenuService.name}.${this.cloneMenu.name}`;
    const isTemplate = !!requestData.isTemplate;
    const overwrite = !!requestData.overwrite;

    const sourceMenu = await this.menuRepository.findOne({
      where: { slug },
      relations: ['menuItems.product', 'branch'],
    });
    if (!sourceMenu) {
      this.logger.warn(`Menu ${slug} not found`, context);
      throw new MenuException(MenuValidation.MENU_NOT_FOUND);
    }

    this.validateCloneTargetDates(requestData.dates, isTemplate, context);

    const menus = await this.transactionManagerService.execute<Menu[]>(
      async (manager) => {
        // Check and write target menus while holding the branch lock
        await this.lockBranch(manager, sourceMenu.branch.id);
        const targets = await this.resolveCloneTargets(
          manager,
          sourceMenu,
          requestData.dates,
          isTemplate,
          overwrite,
          context,
        );

        const syncPlans: MenuItemsSyncPlan[] = [];
        const newMenus: Menu[] = [];
        for (const target of targets) {
          if (target.existedMenu) {
            const existedMenu = await manager.findOne(Menu, {
              where: { id: target.existedMenu.id },
              relations: ['menuItems.product', 'menuItems.promotion', 'branch'],
            });
            if (!existedMenu) {
              this.logger.warn(
                `Menu ${target.existedMenu.slug} not found`,
                context,
              );
              throw new MenuException(MenuValidation.MENU_NOT_FOUND);
            }
            syncPlans.push(
              await this.buildMenuItemsSyncPlan(sourceMenu, existedMenu),
            );
            continue;
          }

          const newMenu = new Menu();
          Object.assign(newMenu, {
            date: target.date,
            isTemplate,
            branch: sourceMenu.branch,
            menuItems: await this.buildMenuItemsFromSource(
              this.getValidMenuItems(sourceMenu),
              target.date,
              sourceMenu.branch.id,
            ),
          });
          newMenus.push(newMenu);
        }

        const syncedMenus = await this.applyMenuItemsSyncPlans(
          manager,
          syncPlans,
        );
        const createdMenus = _.isEmpty(newMenus)
          ? []
          : await manager.save(newMenus);
        return [...syncedMenus, ...createdMenus];
      },
      (result) => {
        this.logger.log(
          `Menu ${slug} cloned to [${result.map((menu) => this.formatMenuDate(menu.date)).join(', ')}]`,
          context,
        );
      },
      (error) => {
        if (error instanceof MenuException) throw error;
        this.logger.error(
          `Error cloning menu: ${error.message}`,
          error.stack,
          context,
        );
        throw new MenuException(MenuValidation.CLONE_MENU_FAILED);
      },
    );

    const sortedMenus = _.sortBy(menus, (menu) =>
      new Date(menu.date).getTime(),
    );
    return this.mapper.mapArray(sortedMenus, Menu, MenuResponseDto);
  }

  /**
   * Make the menu items of the target menu the same as the source menu (same branch)
   * - Products only in source menu: added, promotion is calculated by the target menu date
   * - Products only in target menu: removed
   * - Products in both menus: stock is reset to the default stock of the source menu,
   *   lock status of the target menu is kept
   *
   * @param {string} slug The slug of the target menu
   * @param {CopyMenuItemsRequestDto} requestData
   * @returns {Promise<MenuResponseDto>} The target menu after copied
   * @throws {MenuException} Menu not found, same menu or different branch
   */
  async copyMenuItems(
    slug: string,
    requestData: CopyMenuItemsRequestDto,
  ): Promise<MenuResponseDto> {
    const context = `${MenuService.name}.${this.copyMenuItems.name}`;

    const targetMenu = await this.menuRepository.findOne({
      where: { slug },
      relations: ['menuItems.product', 'menuItems.promotion', 'branch'],
    });
    if (!targetMenu) {
      this.logger.warn(`Target menu ${slug} not found`, context);
      throw new MenuException(MenuValidation.MENU_NOT_FOUND);
    }

    const sourceMenu = await this.menuRepository.findOne({
      where: { slug: requestData.sourceMenuSlug },
      relations: ['menuItems.product', 'branch'],
    });
    if (!sourceMenu) {
      this.logger.warn(
        `Source menu ${requestData.sourceMenuSlug} not found`,
        context,
      );
      throw new MenuException(MenuValidation.MENU_NOT_FOUND);
    }

    if (sourceMenu.id === targetMenu.id) {
      this.logger.warn(`Source menu and target menu are the same`, context);
      throw new MenuException(MenuValidation.SOURCE_AND_TARGET_MENU_SAME);
    }
    if (sourceMenu.branch?.id !== targetMenu.branch?.id) {
      this.logger.warn(
        `Source menu ${sourceMenu.slug} and target menu ${targetMenu.slug} are not in the same branch`,
        context,
      );
      throw new MenuException(MenuValidation.MENU_NOT_SAME_BRANCH);
    }

    const syncPlan = await this.buildMenuItemsSyncPlan(sourceMenu, targetMenu);

    const [menu] = await this.transactionManagerService.execute<Menu[]>(
      async (manager) => this.applyMenuItemsSyncPlans(manager, [syncPlan]),
      () => {
        this.logger.log(
          `Menu items of ${slug} copied from ${sourceMenu.slug}: ${syncPlan.items.length} items, ${syncPlan.removedItems.length} removed`,
          context,
        );
      },
      (error) => {
        this.logger.error(
          `Error copying menu items: ${error.message}`,
          error.stack,
          context,
        );
        throw new MenuException(MenuValidation.COPY_MENU_ITEMS_FAILED);
      },
    );

    return this.mapper.map(menu, Menu, MenuResponseDto);
  }

  /**
   * Lock or unlock many menu items of a menu at once.
   * All or nothing: every slug must be a menu item of this menu.
   *
   * @param {string} slug The slug of the menu
   * @param {BulkLockMenuItemsRequestDto} requestData Menu item slugs and the lock status
   * @returns {Promise<MenuItemResponseDto[]>} The menu items after updated
   * @throws {MenuException} Menu not found or menu items not in the menu
   */
  async bulkLockMenuItems(
    slug: string,
    requestData: BulkLockMenuItemsRequestDto,
  ): Promise<MenuItemResponseDto[]> {
    const context = `${MenuService.name}.${this.bulkLockMenuItems.name}`;

    const menuItems = await this.findMenuItemsInMenu(
      slug,
      requestData.menuItemSlugs,
      context,
    );
    menuItems.forEach((item) => (item.isLocked = requestData.isLocked));

    const savedItems = await this.transactionManagerService.execute<MenuItem[]>(
      async (manager) => manager.save(menuItems),
      () => {
        this.logger.log(
          `${menuItems.length} menu items of menu ${slug} ${requestData.isLocked ? 'locked' : 'unlocked'}`,
          context,
        );
      },
      (error) => {
        this.logger.error(
          `Error locking menu items: ${error.message}`,
          error.stack,
          context,
        );
        throw new MenuException(MenuValidation.LOCK_MENU_ITEMS_FAILED);
      },
    );

    return this.mapper.mapArray(savedItems, MenuItem, MenuItemResponseDto);
  }

  /**
   * Delete many menu items of a menu at once (hard delete, same as deleting one menu item).
   * All or nothing: every slug must be a menu item of this menu.
   *
   * @param {string} slug The slug of the menu
   * @param {BulkMenuItemsRequestDto} requestData Menu item slugs
   * @throws {MenuException} Menu not found or menu items not in the menu
   */
  async bulkDeleteMenuItems(
    slug: string,
    requestData: BulkMenuItemsRequestDto,
  ): Promise<void> {
    const context = `${MenuService.name}.${this.bulkDeleteMenuItems.name}`;

    const menuItems = await this.findMenuItemsInMenu(
      slug,
      requestData.menuItemSlugs,
      context,
    );

    await this.transactionManagerService.execute<MenuItem[]>(
      async (manager) => manager.remove(menuItems),
      () => {
        this.logger.log(
          `${menuItems.length} menu items of menu ${slug} deleted`,
          context,
        );
      },
      (error) => {
        this.logger.error(
          `Error deleting menu items: ${error.message}`,
          error.stack,
          context,
        );
        throw new MenuException(MenuValidation.DELETE_MENU_ITEMS_FAILED);
      },
    );
  }

  /**
   * Find menu items of a menu by slugs, duplicated slugs are counted once
   * @throws {MenuException} Menu not found, or some slugs are not menu items of this menu
   */
  private async findMenuItemsInMenu(
    slug: string,
    menuItemSlugs: string[],
    context: string,
  ): Promise<MenuItem[]> {
    const menu = await this.menuRepository.findOne({
      where: { slug },
      relations: ['menuItems.product', 'menuItems.promotion'],
    });
    if (!menu) {
      this.logger.warn(`Menu ${slug} not found`, context);
      throw new MenuException(MenuValidation.MENU_NOT_FOUND);
    }

    const menuItemBySlug = new Map(
      (menu.menuItems ?? []).map((item) => [item.slug, item]),
    );
    const uniqueSlugs = _.uniq(menuItemSlugs);
    const missingSlugs = uniqueSlugs.filter(
      (itemSlug) => !menuItemBySlug.has(itemSlug),
    );
    if (!_.isEmpty(missingSlugs)) {
      const message = `${MenuValidation.MENU_ITEMS_NOT_IN_MENU.message}: ${missingSlugs.join(', ')}`;
      this.logger.warn(`${message} (menu ${slug})`, context);
      throw new MenuException(MenuValidation.MENU_ITEMS_NOT_IN_MENU, message);
    }

    return uniqueSlugs.map((itemSlug) => menuItemBySlug.get(itemSlug));
  }

  /**
   * Lock the branch row until the transaction ends.
   * Menu slot checks and writes of the same branch are serialized, so concurrent requests
   * can not create duplicated menus (one menu per date, one template menu per day of week).
   * Must be the first query of the transaction: the following reads then see menus committed
   * by the transaction that held the lock before.
   */
  private async lockBranch(
    manager: EntityManager,
    branchId: string,
  ): Promise<void> {
    await manager.findOne(Branch, {
      where: { id: branchId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  /**
   * Day of week of the menu. Day index of old menus may be empty
   * (filled by the scheduler later), fallback to the day of week of the menu date.
   */
  private getMenuDayIndex(menu: Menu): number {
    return menu.dayIndex ?? getDayIndex(menu.date);
  }

  /**
   * Find menus of the branch that use the same slot as the given menu:
   * - any menu (template or not) at the same date
   * - the template menu at the same day of week (for template menu only),
   *   so each branch has at most 7 template menus
   */
  private async findMenusInSlot(
    manager: EntityManager,
    branchId: string,
    date: Date,
    isTemplate: boolean,
    excludeMenuId?: string,
  ): Promise<Menu[]> {
    const dayIndex = getDayIndex(date);
    const excludeCondition: FindOptionsWhere<Menu> = excludeMenuId
      ? { id: Not(excludeMenuId) }
      : {};
    const where: FindOptionsWhere<Menu>[] = [
      { ...excludeCondition, branch: { id: branchId }, date },
    ];
    if (isTemplate) {
      where.push(
        {
          ...excludeCondition,
          branch: { id: branchId },
          isTemplate: true,
          dayIndex,
        },
        // Template menus without day index, filtered by their date below
        {
          ...excludeCondition,
          branch: { id: branchId },
          isTemplate: true,
          dayIndex: IsNull(),
        },
      );
    }

    const menus = (await manager.find(Menu, { where })) ?? [];
    return menus.filter(
      (menu) =>
        !menu.isTemplate ||
        !_.isNil(menu.dayIndex) ||
        this.getMenuDayIndex(menu) === dayIndex,
    );
  }

  /**
   * Resolve the menu (if any) at each target date of a clone request
   * @throws {MenuException} Target date is used by a menu of the other type
   * @throws {MenuException} Target date already has a menu and overwrite is disabled
   * @throws {MenuException} Target menu is the source menu
   */
  private async resolveCloneTargets(
    manager: EntityManager,
    sourceMenu: Menu,
    dates: Date[],
    isTemplate: boolean,
    overwrite: boolean,
    context: string,
  ): Promise<{ date: Date; existedMenu?: Menu }[]> {
    const conflictDates: string[] = [];
    const existedDates: string[] = [];
    const targets: { date: Date; existedMenu?: Menu }[] = [];
    for (const date of dates) {
      const menusInSlot = await this.findMenusInSlot(
        manager,
        sourceMenu.branch.id,
        date,
        isTemplate,
      );
      const dayIndex = getDayIndex(date);
      const sameSlotMenu = menusInSlot.find((menu) =>
        isTemplate
          ? menu.isTemplate && this.getMenuDayIndex(menu) === dayIndex
          : !menu.isTemplate,
      );
      const otherMenus = menusInSlot.filter(
        (menu) => menu.id !== sameSlotMenu?.id,
      );

      if (!_.isEmpty(otherMenus)) {
        conflictDates.push(this.formatMenuDate(date));
        continue;
      }
      if (sameSlotMenu) {
        if (sameSlotMenu.id === sourceMenu.id) {
          this.logger.warn(
            `Target date ${this.formatMenuDate(date)} is the source menu`,
            context,
          );
          throw new MenuException(MenuValidation.SOURCE_AND_TARGET_MENU_SAME);
        }
        if (!overwrite) {
          existedDates.push(this.formatMenuDate(date));
          continue;
        }
      }
      targets.push({ date, existedMenu: sameSlotMenu });
    }

    if (!_.isEmpty(conflictDates)) {
      const message = `${MenuValidation.MENU_DATE_EXIST.message}: ${conflictDates.join(', ')}`;
      this.logger.warn(message, context);
      throw new MenuException(MenuValidation.MENU_DATE_EXIST, message);
    }
    if (!_.isEmpty(existedDates)) {
      const message = `${MenuValidation.TARGET_MENU_EXIST.message}: ${existedDates.join(', ')}`;
      this.logger.warn(message, context);
      throw new MenuException(MenuValidation.TARGET_MENU_EXIST, message);
    }
    return targets;
  }

  /**
   * Must be called after locking the branch, inside the same transaction as the write
   * @throws {MenuException} Template menu already exist for the day of week
   * @throws {MenuException} Menu already exist for the date
   */
  private async validateMenuSlotAvailable(
    manager: EntityManager,
    branchId: string,
    date: Date,
    isTemplate: boolean,
    excludeMenuId: string | undefined,
    context: string,
  ): Promise<void> {
    const menus = await this.findMenusInSlot(
      manager,
      branchId,
      date,
      isTemplate,
      excludeMenuId,
    );
    if (_.isEmpty(menus)) return;

    const dayIndex = getDayIndex(date);
    const isTemplateExisted =
      isTemplate &&
      menus.some(
        (menu) => menu.isTemplate && this.getMenuDayIndex(menu) === dayIndex,
      );
    if (isTemplateExisted) {
      this.logger.warn(`Template menu for ${date} already exist`, context);
      throw new MenuException(MenuValidation.TEMPLATE_EXIST);
    }

    this.logger.warn(`Menu for ${date} already exist`, context);
    throw new MenuException(MenuValidation.MENU_DATE_EXIST);
  }

  /**
   * @throws {MenuException} Target date is in the past
   * @throws {MenuException} Target dates are duplicated (same day of week for template menu)
   */
  private validateCloneTargetDates(
    dates: Date[],
    isTemplate: boolean,
    context: string,
  ): void {
    const pastDates = dates.filter((date) =>
      moment(date).isBefore(moment(), 'day'),
    );
    if (!_.isEmpty(pastDates)) {
      const message = `${MenuValidation.TARGET_DATE_IN_PAST.message}: ${pastDates.map((date) => this.formatMenuDate(date)).join(', ')}`;
      this.logger.warn(message, context);
      throw new MenuException(MenuValidation.TARGET_DATE_IN_PAST, message);
    }

    // Template menus are unique by day of week, normal menus are unique by date
    const slotKeys = dates.map((date) =>
      isTemplate ? getDayIndex(date).toString() : this.formatMenuDate(date),
    );
    if (_.uniq(slotKeys).length !== slotKeys.length) {
      this.logger.warn(`Target dates are duplicated`, context);
      throw new MenuException(MenuValidation.DUPLICATE_TARGET_DATE);
    }
  }

  /**
   * Menu items to be copied: skip items of deleted products, one item per product
   */
  private getValidMenuItems(menu: Menu): MenuItem[] {
    return _.uniqBy(
      (menu.menuItems ?? []).filter((item) => item.product),
      (item) => item.product.id,
    );
  }

  /**
   * Stock is only applied for limited products
   */
  private getStockFromSource(sourceItem: MenuItem): number | null {
    return sourceItem.product.isLimit
      ? (sourceItem.defaultStock ?? null)
      : null;
  }

  /**
   * Create new menu items (not saved) from source menu items for a menu at the given date
   */
  private async buildMenuItemsFromSource(
    sourceItems: MenuItem[],
    date: Date,
    branchId: string,
  ): Promise<MenuItem[]> {
    return Promise.all(
      sourceItems.map(async (sourceItem) => {
        const promotion =
          await this.promotionUtils.getPromotionByProductAndBranch(
            date,
            branchId,
            sourceItem.product.id,
          );
        const stock = this.getStockFromSource(sourceItem);
        const menuItem = new MenuItem();
        Object.assign(menuItem, {
          product: sourceItem.product,
          isLocked: sourceItem.isLocked,
          defaultStock: stock,
          currentStock: stock,
          promotion,
        });
        return menuItem;
      }),
    );
  }

  /**
   * Calculate changes to make menu items of the target menu the same as the source menu
   */
  private async buildMenuItemsSyncPlan(
    sourceMenu: Menu,
    targetMenu: Menu,
  ): Promise<MenuItemsSyncPlan> {
    const sourceItemByProductId = new Map(
      this.getValidMenuItems(sourceMenu).map((item) => [item.product.id, item]),
    );

    const keptItems: MenuItem[] = [];
    const removedItems: MenuItem[] = [];
    const keptProductIds = new Set<string>();
    for (const item of targetMenu.menuItems ?? []) {
      const sourceItem = item.product
        ? sourceItemByProductId.get(item.product.id)
        : undefined;
      // Remove items not in source menu, deleted products and duplicated products
      if (!sourceItem || keptProductIds.has(item.product.id)) {
        removedItems.push(item);
        continue;
      }

      // Reset stock follow the source menu, keep lock status of the target menu
      const stock = this.getStockFromSource(sourceItem);
      Object.assign(item, { defaultStock: stock, currentStock: stock });
      keptItems.push(item);
      keptProductIds.add(item.product.id);
    }

    const addedItems = await this.buildMenuItemsFromSource(
      [...sourceItemByProductId.values()].filter(
        (item) => !keptProductIds.has(item.product.id),
      ),
      targetMenu.date,
      targetMenu.branch.id,
    );
    addedItems.forEach((item) => Object.assign(item, { menu: targetMenu }));

    return {
      menu: targetMenu,
      items: [...keptItems, ...addedItems],
      removedItems,
    };
  }

  /**
   * Save changes of menu items, must be called inside a transaction
   * @returns {Promise<Menu[]>} Menus with menu items after synced
   */
  private async applyMenuItemsSyncPlans(
    manager: EntityManager,
    syncPlans: MenuItemsSyncPlan[],
  ): Promise<Menu[]> {
    const menus: Menu[] = [];
    for (const syncPlan of syncPlans) {
      if (!_.isEmpty(syncPlan.removedItems)) {
        await manager.remove(syncPlan.removedItems);
      }
      if (!_.isEmpty(syncPlan.items)) {
        await manager.save(syncPlan.items);
      }
      syncPlan.menu.menuItems = syncPlan.items;
      menus.push(syncPlan.menu);
    }
    return menus;
  }

  private formatMenuDate(date: Date): string {
    return moment(date).format('YYYY-MM-DD');
  }
}
