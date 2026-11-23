import { Test, TestingModule } from '@nestjs/testing';
import { MenuService } from './menu.service';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Menu } from './menu.entity';
import { Branch } from 'src/branch/branch.entity';
import {
  MockType,
  repositoryMockFactory,
} from 'src/test-utils/repository-mock.factory';
import { DataSource, IsNull, Not, Repository } from 'typeorm';
import { mapperMockFactory } from 'src/test-utils/mapper-mock.factory';
import { Mapper } from '@automapper/core';
import { MenuException } from './menu.exception';
import { MAPPER_MODULE_PROVIDER } from 'src/app/app.constants';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { GetAllMenuQueryRequestDto, UpdateMenuDto } from './menu.dto';
import { getDayIndex } from 'src/helper';
import { BranchException } from 'src/branch/branch.exception';
import { MenuUtils } from './menu.utils';
import { TransactionManagerService } from 'src/db/transaction-manager.service';
import { dataSourceMockFactory } from 'src/test-utils/datasource-mock.factory';
import { User } from 'src/user/user.entity';
import { PromotionUtils } from 'src/promotion/promotion.utils';
import { MenuValidation } from './menu.validation';
import { MenuItem } from 'src/menu-item/menu-item.entity';
import { Product } from 'src/product/product.entity';
import { Promotion } from 'src/promotion/promotion.entity';
import moment from 'moment';

describe('MenuService', () => {
  let service: MenuService;
  let menuRepositoryMock: MockType<Repository<Menu>>;
  let branchRepositoryMock: MockType<Repository<Branch>>;
  let mapperMock: MockType<Mapper>;
  let dataSourceMock: MockType<DataSource>;
  let promotionUtilsMock: { getPromotionByProductAndBranch: jest.Mock };

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MenuService,
        MenuUtils,
        TransactionManagerService,
        {
          provide: DataSource,
          useFactory: dataSourceMockFactory,
        },
        {
          provide: getRepositoryToken(Menu),
          useFactory: repositoryMockFactory,
        },
        {
          provide: getRepositoryToken(Branch),
          useFactory: repositoryMockFactory,
        },
        {
          provide: MAPPER_MODULE_PROVIDER,
          useFactory: mapperMockFactory,
        },
        {
          provide: WINSTON_MODULE_NEST_PROVIDER,
          useValue: console,
        },
        {
          provide: getRepositoryToken(User),
          useFactory: repositoryMockFactory,
        },
        {
          provide: PromotionUtils,
          useValue: { getPromotionByProductAndBranch: jest.fn() },
        },
      ],
    }).compile();

    service = module.get<MenuService>(MenuService);
    menuRepositoryMock = module.get(getRepositoryToken(Menu));
    branchRepositoryMock = module.get(getRepositoryToken(Branch));
    mapperMock = module.get(MAPPER_MODULE_PROVIDER);
    dataSourceMock = module.get(DataSource);
    promotionUtilsMock = module.get(PromotionUtils);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  describe('Get all menus', () => {
    it('should return all menus', async () => {
      // Mock input
      const mockOptions = { page: 1, size: 10 } as GetAllMenuQueryRequestDto;

      // Mock output
      const menu = {
        branch: {
          name: 'Mock branch name',
          address: 'Mock address',
          createdAt: new Date(),
          slug: 'mock-branch-slug',
        } as Branch,
        createdAt: new Date(),
        slug: 'mock-menu-slug',
      } as Menu;
      const menus = [menu];

      // Mock implementation
      menuRepositoryMock.findAndCount.mockReturnValue([menus, 1]);
      mapperMock.mapArray.mockReturnValue(menus);

      // Actual call
      const result = await service.getAllMenus(mockOptions);

      // Assertions
      expect(result.items).toEqual(menus);
    });
  });

  // describe('Get menu by slug', () => {
  //   it('should return a menu', async () => {
  //     // Mock input
  //     const mockSlug = 'mock-slug';

  //     // Mock output
  //     const menu = {
  //       day: 'Monday',
  //       branch: {
  //         name: 'Mock branch name',
  //         address: 'Mock address',
  //         createdAt: new Date(),
  //         slug: 'mock-branch-slug',
  //       } as Branch,
  //       createdAt: new Date(),
  //       slug: 'mock-menu-slug',
  //     } as Menu;

  //     // Mock implementation
  //     menuRepositoryMock.findOne.mockReturnValue(menu);
  //     mapperMock.map.mockReturnValue(menu);

  //     // Assertions
  //     expect(await service.getMenu(mockSlug)).toEqual(menu);
  //   });

  //   it('should throw an error if menu is not found', async () => {
  //     // Mock input
  //     const mockSlug = 'mock-slug';

  //     // Mock output
  //     const menu = null;

  //     // Mock implementation
  //     menuRepositoryMock.findOne.mockReturnValue(menu);

  //     // Assertions
  //     expect(service.getMenu()).rejects.toThrow(MenuException);
  //   });
  // });

  describe('Create menu', () => {
    it('should be throw an menu exception if branch is not found', async () => {
      // Mock input
      const mockMenu = {
        date: new Date(),
        branchSlug: '',
        isTemplate: false,
      };

      // Mock implementation
      branchRepositoryMock.findOne.mockReturnValue(null);

      // Assertions
      expect(service.createMenu(mockMenu)).rejects.toThrow(BranchException);
    });

    it('should create a menu', async () => {
      // Mock input
      const mockMenu = {
        date: new Date(),
        branchSlug: 'mock-branch-slug',
        isTemplate: false,
      };

      // Mock output
      const menu = {
        branch: {
          name: 'Mock branch name',
          address: 'Mock address',
          createdAt: new Date(),
          slug: 'mock-branch-slug',
        } as Branch,
        createdAt: new Date(),
        slug: 'mock-menu-slug',
      } as Menu;

      // Mock implementation
      mapperMock.map.mockReturnValue(menu);

      const queryRunner = dataSourceMock.createQueryRunner();
      dataSourceMock.createQueryRunner = jest.fn().mockReturnValue({
        ...queryRunner,
        manager: {
          findOne: jest.fn(),
          find: jest.fn().mockResolvedValue([]),
          save: jest.fn().mockResolvedValue(menu),
        },
      });

      // Assertions
      expect(await service.createMenu(mockMenu)).toEqual(menu);
    });
  });

  describe('Delete menu', () => {
    it('should be throw an menu exception if menu is not found', async () => {
      // Mock input
      const mockSlug = 'mock-slug';

      // Mock implementation
      menuRepositoryMock.findOne.mockReturnValue(null);

      // Assertions
      expect(service.deleteMenu(mockSlug)).rejects.toThrow(MenuException);
    });

    it('should delete a menu', async () => {
      // Mock input
      const mockSlug = 'mock-slug';

      const menuMock = {
        day: 'Monday',
        branch: {
          name: 'Mock branch name',
          address: 'Mock address',
          createdAt: new Date(),
          slug: 'mock-branch-slug',
        } as Branch,
        createdAt: new Date(),
        slug: 'mock-menu-slug',
      };

      // Mock output
      const expectedValue = 1;

      // Mock implementation
      menuRepositoryMock.findOne.mockReturnValue(menuMock);
      menuRepositoryMock.softDelete.mockReturnValue({ affected: 1 });

      // Assertions
      expect(await service.deleteMenu(mockSlug)).toEqual(expectedValue);
    });
  });

  describe('Restore menu', () => {
    it('should be throw an menu exception if menu is not found', async () => {
      // Mock input
      const mockSlug = 'mock-slug';

      // Mock implementation
      menuRepositoryMock.findOne.mockReturnValue(null);

      // Assertions
      expect(service.restoreMenu(mockSlug)).rejects.toThrow(MenuException);
    });

    it('should restore a menu', async () => {
      // Mock input
      const mockSlug = 'mock-menu-slug';

      // Mock output
      const menuMock = {
        branch: {
          name: 'Mock branch name',
          address: 'Mock address',
          createdAt: new Date(),
          slug: 'mock-branch-slug',
        } as Branch,
        createdAt: new Date(),
        slug: 'mock-menu-slug',
      } as Menu;

      // Mock implementation
      menuRepositoryMock.findOne.mockReturnValue(menuMock);
      const queryRunner = dataSourceMock.createQueryRunner();
      dataSourceMock.createQueryRunner = jest.fn().mockReturnValue({
        ...queryRunner,
        manager: { recover: jest.fn().mockResolvedValue(menuMock) },
      });
      mapperMock.map.mockReturnValue(menuMock);

      // Assertions
      expect(await service.restoreMenu(mockSlug)).toEqual(menuMock);
    });
  });

  // Fixtures for menu date constraint, clone menu and copy menu items
  const branch = { id: 'branch-id', slug: 'branch-slug' } as Branch;
  const limitProduct = { id: 'limit-product-id', isLimit: true } as Product;
  const normalProduct = { id: 'normal-product-id', isLimit: false } as Product;
  const extraProduct = { id: 'extra-product-id', isLimit: false } as Product;
  const promotion = { id: 'promotion-id' } as Promotion;
  const daysFromToday = (days: number) =>
    moment().add(days, 'day').startOf('day').toDate();

  const buildSourceMenu = () =>
    ({
      id: 'source-menu-id',
      slug: 'source-menu-slug',
      date: daysFromToday(0),
      isTemplate: true,
      dayIndex: getDayIndex(daysFromToday(0)),
      branch,
      menuItems: [
        {
          product: limitProduct,
          defaultStock: 50,
          currentStock: 10,
          isLocked: true,
        } as MenuItem,
        {
          product: normalProduct,
          defaultStock: 20,
          currentStock: 5,
          isLocked: false,
        } as MenuItem,
        // Product was deleted
        {
          product: null,
          defaultStock: 10,
          currentStock: 10,
          isLocked: false,
        } as MenuItem,
      ],
    }) as Menu;

  const buildTargetMenu = () => {
    const keptItem = {
      product: limitProduct,
      defaultStock: 30,
      currentStock: 3,
      isLocked: false,
    } as MenuItem;
    const extraItem = {
      product: extraProduct,
      defaultStock: null,
      currentStock: null,
      isLocked: false,
    } as MenuItem;
    const deletedProductItem = {
      product: null,
      defaultStock: null,
      currentStock: null,
      isLocked: false,
    } as MenuItem;
    const duplicatedItem = {
      product: limitProduct,
      defaultStock: 5,
      currentStock: 5,
      isLocked: false,
    } as MenuItem;
    const menu = {
      id: 'target-menu-id',
      slug: 'target-menu-slug',
      date: daysFromToday(1),
      isTemplate: false,
      dayIndex: getDayIndex(daysFromToday(1)),
      branch,
      menuItems: [keptItem, extraItem, deletedProductItem, duplicatedItem],
    } as Menu;
    return { menu, keptItem, extraItem, deletedProductItem, duplicatedItem };
  };

  // Mock the transaction manager: slot checks and writes run inside the transaction
  const mockTransactionManager = () => {
    const manager = {
      // Lock branch row (Branch) or load menu (Menu)
      findOne: jest.fn().mockResolvedValue(null),
      find: jest.fn().mockResolvedValue([]),
      save: jest.fn(async (entities) => entities),
      remove: jest.fn(async (entities) => entities),
      recover: jest.fn(async (entity) => entity),
    };
    const queryRunner = dataSourceMock.createQueryRunner();
    dataSourceMock.createQueryRunner = jest.fn().mockReturnValue({
      ...queryRunner,
      manager,
    });
    return manager;
  };

  const expectBranchLockedBeforeChecking = (
    manager: ReturnType<typeof mockTransactionManager>,
  ) => {
    expect(manager.findOne).toHaveBeenCalledWith(Branch, {
      where: { id: branch.id },
      lock: { mode: 'pessimistic_write' },
    });
    expect(manager.findOne.mock.invocationCallOrder[0]).toBeLessThan(
      manager.find.mock.invocationCallOrder[0],
    );
  };

  describe('Menu date constraint', () => {
    it('should throw when restoring a menu whose date is used by another menu', async () => {
      const date = daysFromToday(1);
      const deletedMenu = {
        id: 'deleted-menu-id',
        slug: 'deleted-menu-slug',
        date,
        isTemplate: false,
        branch,
      } as Menu;
      menuRepositoryMock.findOne.mockReturnValue(deletedMenu);
      const manager = mockTransactionManager();
      manager.find.mockResolvedValue([
        { id: 'other-menu-id', isTemplate: false } as Menu,
      ]);

      await expect(service.restoreMenu(deletedMenu.slug)).rejects.toThrow(
        MenuValidation.MENU_DATE_EXIST.message,
      );
      expectBranchLockedBeforeChecking(manager);
      expect(manager.find).toHaveBeenCalledWith(Menu, {
        where: [{ id: Not(deletedMenu.id), branch: { id: branch.id }, date }],
      });
      expect(manager.recover).not.toHaveBeenCalled();
    });

    it('should throw when restoring a template menu whose day of week already has a template', async () => {
      const date = daysFromToday(1);
      const deletedMenu = {
        id: 'deleted-menu-id',
        slug: 'deleted-menu-slug',
        date,
        isTemplate: true,
        branch,
      } as Menu;
      menuRepositoryMock.findOne.mockReturnValue(deletedMenu);
      const manager = mockTransactionManager();
      manager.find.mockResolvedValue([
        {
          id: 'other-template-id',
          isTemplate: true,
          dayIndex: getDayIndex(date),
        } as Menu,
      ]);

      await expect(service.restoreMenu(deletedMenu.slug)).rejects.toThrow(
        MenuValidation.TEMPLATE_EXIST.message,
      );
      expect(manager.recover).not.toHaveBeenCalled();
    });

    it('should restore a menu when its date is still available', async () => {
      const deletedMenu = {
        id: 'deleted-menu-id',
        slug: 'deleted-menu-slug',
        date: daysFromToday(1),
        isTemplate: false,
        branch,
      } as Menu;
      menuRepositoryMock.findOne.mockReturnValue(deletedMenu);
      const manager = mockTransactionManager();

      expect(await service.restoreMenu(deletedMenu.slug)).toEqual(deletedMenu);
      expectBranchLockedBeforeChecking(manager);
      expect(manager.recover).toHaveBeenCalledWith(deletedMenu);
    });

    it('should throw when creating a menu at a date that already has a menu', async () => {
      branchRepositoryMock.findOne.mockReturnValue(branch);
      const manager = mockTransactionManager();
      manager.find.mockResolvedValue([
        { id: 'existed-menu-id', isTemplate: true, dayIndex: 0 } as Menu,
      ]);

      await expect(
        service.createMenu({
          date: daysFromToday(1),
          branchSlug: branch.slug,
          isTemplate: false,
        }),
      ).rejects.toThrow(MenuValidation.MENU_DATE_EXIST.message);
      expectBranchLockedBeforeChecking(manager);
      expect(manager.save).not.toHaveBeenCalled();
    });

    it('should throw when creating a template menu for a day of week that already has one', async () => {
      const date = daysFromToday(1);
      branchRepositoryMock.findOne.mockReturnValue(branch);
      const manager = mockTransactionManager();
      manager.find.mockResolvedValue([
        {
          id: 'existed-menu-id',
          isTemplate: true,
          dayIndex: getDayIndex(date),
        } as Menu,
      ]);

      await expect(
        service.createMenu({ date, branchSlug: branch.slug, isTemplate: true }),
      ).rejects.toThrow(MenuValidation.TEMPLATE_EXIST.message);
      expect(manager.save).not.toHaveBeenCalled();
    });

    it('should count a template menu without day index by the day of week of its date', async () => {
      const date = daysFromToday(1);
      branchRepositoryMock.findOne.mockReturnValue(branch);
      const manager = mockTransactionManager();
      manager.find.mockResolvedValue([
        // Same day of week, day index not filled yet
        {
          id: 'same-day-template-id',
          isTemplate: true,
          dayIndex: null,
          date: daysFromToday(8),
        } as Menu,
      ]);

      await expect(
        service.createMenu({ date, branchSlug: branch.slug, isTemplate: true }),
      ).rejects.toThrow(MenuValidation.TEMPLATE_EXIST.message);
    });

    it('should ignore a template menu without day index of another day of week', async () => {
      const date = daysFromToday(1);
      const createdMenu = { slug: 'created-menu-slug' } as Menu;
      branchRepositoryMock.findOne.mockReturnValue(branch);
      mapperMock.map.mockReturnValue(createdMenu);
      const manager = mockTransactionManager();
      manager.find.mockResolvedValue([
        {
          id: 'other-day-template-id',
          isTemplate: true,
          dayIndex: null,
          date: daysFromToday(2),
        } as Menu,
      ]);

      expect(
        await service.createMenu({
          date,
          branchSlug: branch.slug,
          isTemplate: true,
        }),
      ).toEqual(createdMenu);
      expect(manager.find).toHaveBeenCalledWith(Menu, {
        where: [
          { branch: { id: branch.id }, date },
          {
            branch: { id: branch.id },
            isTemplate: true,
            dayIndex: getDayIndex(date),
          },
          { branch: { id: branch.id }, isTemplate: true, dayIndex: IsNull() },
        ],
      });
      expect(manager.save).toHaveBeenCalledWith(createdMenu);
    });

    it('should exclude the updated menu itself and refresh day index when updating', async () => {
      const date = daysFromToday(1);
      const menu = {
        id: 'menu-id',
        slug: 'menu-slug',
        isTemplate: true,
        dayIndex: 6,
        branch,
      } as Menu;
      menuRepositoryMock.findOne.mockReturnValue(menu);
      branchRepositoryMock.findOne.mockReturnValue(branch);
      const manager = mockTransactionManager();

      await service.updateMenu('menu-slug', {
        date,
        branchSlug: branch.slug,
      } as UpdateMenuDto);

      expectBranchLockedBeforeChecking(manager);
      expect(manager.find).toHaveBeenCalledWith(Menu, {
        where: [
          { id: Not('menu-id'), branch: { id: branch.id }, date },
          {
            id: Not('menu-id'),
            branch: { id: branch.id },
            isTemplate: true,
            dayIndex: getDayIndex(date),
          },
          {
            id: Not('menu-id'),
            branch: { id: branch.id },
            isTemplate: true,
            dayIndex: IsNull(),
          },
        ],
      });
      expect(manager.save).toHaveBeenCalledWith(
        expect.objectContaining({
          isTemplate: true,
          dayIndex: getDayIndex(date),
        }),
      );
    });

    it('should throw when updating a menu to a day of week that already has a template', async () => {
      const date = daysFromToday(1);
      const menu = {
        id: 'menu-id',
        slug: 'menu-slug',
        isTemplate: true,
        branch,
      } as Menu;
      menuRepositoryMock.findOne.mockReturnValue(menu);
      branchRepositoryMock.findOne.mockReturnValue(branch);
      const manager = mockTransactionManager();
      manager.find.mockResolvedValue([
        {
          id: 'other-template-id',
          isTemplate: true,
          dayIndex: getDayIndex(date),
        } as Menu,
      ]);

      await expect(
        service.updateMenu('menu-slug', {
          date,
          branchSlug: branch.slug,
        } as UpdateMenuDto),
      ).rejects.toThrow(MenuValidation.TEMPLATE_EXIST.message);
      expect(manager.save).not.toHaveBeenCalled();
    });
  });

  describe('Clone menu', () => {
    it('should throw if source menu is not found', async () => {
      menuRepositoryMock.findOne.mockReturnValue(null);

      await expect(
        service.cloneMenu('source-menu-slug', { dates: [daysFromToday(1)] }),
      ).rejects.toThrow(MenuValidation.MENU_NOT_FOUND.message);
    });

    it('should throw if a target date is in the past', async () => {
      menuRepositoryMock.findOne.mockReturnValue(buildSourceMenu());

      await expect(
        service.cloneMenu('source-menu-slug', { dates: [daysFromToday(-1)] }),
      ).rejects.toThrow(MenuValidation.TARGET_DATE_IN_PAST.message);
    });

    it('should throw if target dates are duplicated', async () => {
      menuRepositoryMock.findOne.mockReturnValue(buildSourceMenu());

      await expect(
        service.cloneMenu('source-menu-slug', {
          dates: [daysFromToday(1), daysFromToday(1)],
        }),
      ).rejects.toThrow(MenuValidation.DUPLICATE_TARGET_DATE.message);
    });

    it('should throw if template target dates are on the same day of week', async () => {
      menuRepositoryMock.findOne.mockReturnValue(buildSourceMenu());

      await expect(
        service.cloneMenu('source-menu-slug', {
          dates: [daysFromToday(1), daysFromToday(8)],
          isTemplate: true,
        }),
      ).rejects.toThrow(MenuValidation.DUPLICATE_TARGET_DATE.message);
    });

    it('should throw if a target date is used by a menu of the other type', async () => {
      menuRepositoryMock.findOne.mockReturnValue(buildSourceMenu());
      const manager = mockTransactionManager();
      manager.find.mockResolvedValue([
        { id: 'template-menu-id', isTemplate: true, dayIndex: 0 } as Menu,
      ]);

      await expect(
        service.cloneMenu('source-menu-slug', {
          dates: [daysFromToday(1)],
          overwrite: true,
        }),
      ).rejects.toThrow(MenuValidation.MENU_DATE_EXIST.message);
      expect(manager.save).not.toHaveBeenCalled();
    });

    it('should throw if a target date already has a menu and overwrite is disabled', async () => {
      menuRepositoryMock.findOne.mockReturnValue(buildSourceMenu());
      const manager = mockTransactionManager();
      manager.find.mockResolvedValue([
        { id: 'existed-menu-id', isTemplate: false } as Menu,
      ]);

      await expect(
        service.cloneMenu('source-menu-slug', { dates: [daysFromToday(1)] }),
      ).rejects.toThrow(MenuValidation.TARGET_MENU_EXIST.message);
      expectBranchLockedBeforeChecking(manager);
      expect(manager.save).not.toHaveBeenCalled();
    });

    it('should throw if a template target day of week already has a template and overwrite is disabled', async () => {
      const date = daysFromToday(3);
      menuRepositoryMock.findOne.mockReturnValue(buildSourceMenu());
      const manager = mockTransactionManager();
      manager.find.mockResolvedValue([
        {
          id: 'existed-template-id',
          isTemplate: true,
          dayIndex: getDayIndex(date),
          date: daysFromToday(-4),
        } as Menu,
      ]);

      await expect(
        service.cloneMenu('source-menu-slug', {
          dates: [date],
          isTemplate: true,
        }),
      ).rejects.toThrow(MenuValidation.TARGET_MENU_EXIST.message);
      expect(manager.save).not.toHaveBeenCalled();
    });

    it('should throw if the target menu is the source menu', async () => {
      const sourceMenu = buildSourceMenu();
      menuRepositoryMock.findOne.mockReturnValue(sourceMenu);
      const manager = mockTransactionManager();
      manager.find.mockResolvedValue([sourceMenu]);

      await expect(
        service.cloneMenu('source-menu-slug', {
          dates: [daysFromToday(7)],
          isTemplate: true,
          overwrite: true,
        }),
      ).rejects.toThrow(MenuValidation.SOURCE_AND_TARGET_MENU_SAME.message);
    });

    it('should create menus with copied menu items at target dates', async () => {
      const dates = [daysFromToday(2), daysFromToday(1)];
      menuRepositoryMock.findOne.mockReturnValue(buildSourceMenu());
      promotionUtilsMock.getPromotionByProductAndBranch.mockResolvedValue(
        promotion,
      );
      const manager = mockTransactionManager();

      const result = (await service.cloneMenu('source-menu-slug', {
        dates,
      })) as unknown as Menu[];

      expectBranchLockedBeforeChecking(manager);
      expect(manager.remove).not.toHaveBeenCalled();
      expect(result.map((menu) => menu.date)).toEqual([dates[1], dates[0]]);
      result.forEach((menu) => {
        expect(menu.isTemplate).toBe(false);
        expect(menu.branch).toBe(branch);
        expect(menu.menuItems).toEqual([
          expect.objectContaining({
            product: limitProduct,
            isLocked: true,
            defaultStock: 50,
            currentStock: 50,
            promotion,
          }),
          expect.objectContaining({
            product: normalProduct,
            isLocked: false,
            defaultStock: null,
            currentStock: null,
            promotion,
          }),
        ]);
      });
      expect(
        promotionUtilsMock.getPromotionByProductAndBranch,
      ).toHaveBeenCalledWith(dates[0], branch.id, limitProduct.id);
    });

    it('should replace menu items of the existing menu when overwrite is enabled', async () => {
      const sourceMenu = buildSourceMenu();
      const { menu: targetMenu, keptItem, extraItem } = buildTargetMenu();
      menuRepositoryMock.findOne.mockReturnValue(sourceMenu);
      promotionUtilsMock.getPromotionByProductAndBranch.mockResolvedValue(
        promotion,
      );
      const manager = mockTransactionManager();
      manager.find.mockResolvedValue([
        { id: targetMenu.id, isTemplate: false } as Menu,
      ]);
      // First call locks the branch, then loads the existing menu with its items
      manager.findOne.mockImplementation(async (entity) =>
        entity === Menu ? targetMenu : branch,
      );

      const result = (await service.cloneMenu('source-menu-slug', {
        dates: [targetMenu.date],
        overwrite: true,
      })) as unknown as Menu[];

      expect(result).toEqual([targetMenu]);
      expect(manager.remove).toHaveBeenCalledWith(
        expect.arrayContaining([extraItem]),
      );
      expect(targetMenu.menuItems).toHaveLength(2);
      expect(targetMenu.menuItems[0]).toBe(keptItem);
      expect(targetMenu.menuItems[1]).toEqual(
        expect.objectContaining({ product: normalProduct }),
      );
    });
  });

  describe('Copy menu items', () => {
    it('should throw if target menu is not found', async () => {
      menuRepositoryMock.findOne.mockReturnValue(null);

      await expect(
        service.copyMenuItems('target-menu-slug', {
          sourceMenuSlug: 'source-menu-slug',
        }),
      ).rejects.toThrow(MenuValidation.MENU_NOT_FOUND.message);
    });

    it('should throw if source menu is not found', async () => {
      menuRepositoryMock.findOne
        .mockReturnValueOnce(buildTargetMenu().menu)
        .mockReturnValueOnce(null);

      await expect(
        service.copyMenuItems('target-menu-slug', {
          sourceMenuSlug: 'source-menu-slug',
        }),
      ).rejects.toThrow(MenuValidation.MENU_NOT_FOUND.message);
    });

    it('should throw if source menu and target menu are the same', async () => {
      const menu = buildTargetMenu().menu;
      menuRepositoryMock.findOne.mockReturnValue(menu);

      await expect(
        service.copyMenuItems(menu.slug, { sourceMenuSlug: menu.slug }),
      ).rejects.toThrow(MenuValidation.SOURCE_AND_TARGET_MENU_SAME.message);
    });

    it('should throw if source menu and target menu are in different branches', async () => {
      const sourceMenu = {
        ...buildSourceMenu(),
        branch: { id: 'other-branch-id' } as Branch,
      } as Menu;
      menuRepositoryMock.findOne
        .mockReturnValueOnce(buildTargetMenu().menu)
        .mockReturnValueOnce(sourceMenu);

      await expect(
        service.copyMenuItems('target-menu-slug', {
          sourceMenuSlug: 'source-menu-slug',
        }),
      ).rejects.toThrow(MenuValidation.MENU_NOT_SAME_BRANCH.message);
    });

    it('should make menu items of the target menu the same as the source menu', async () => {
      const sourceMenu = buildSourceMenu();
      const {
        menu: targetMenu,
        keptItem,
        extraItem,
        deletedProductItem,
        duplicatedItem,
      } = buildTargetMenu();
      menuRepositoryMock.findOne
        .mockReturnValueOnce(targetMenu)
        .mockReturnValueOnce(sourceMenu);
      promotionUtilsMock.getPromotionByProductAndBranch.mockResolvedValue(
        promotion,
      );
      const manager = mockTransactionManager();

      const result = (await service.copyMenuItems('target-menu-slug', {
        sourceMenuSlug: 'source-menu-slug',
      })) as unknown as Menu;

      // Not in source menu, deleted product and duplicated product are removed
      expect(manager.remove).toHaveBeenCalledWith([
        extraItem,
        deletedProductItem,
        duplicatedItem,
      ]);
      // Kept item: stock is reset from the source menu, lock status is kept
      expect(keptItem).toEqual(
        expect.objectContaining({
          defaultStock: 50,
          currentStock: 50,
          isLocked: false,
        }),
      );
      // Added item: copied from the source menu, promotion by target menu date
      const addedItem = result.menuItems[1];
      expect(addedItem).toEqual(
        expect.objectContaining({
          product: normalProduct,
          isLocked: false,
          defaultStock: null,
          currentStock: null,
          promotion,
        }),
      );
      expect(addedItem.menu).toBe(targetMenu);
      expect(result.menuItems[0]).toBe(keptItem);
      expect(result.menuItems).toHaveLength(2);
      expect(manager.save.mock.calls[0][0]).toBe(result.menuItems);
      expect(
        promotionUtilsMock.getPromotionByProductAndBranch,
      ).toHaveBeenCalledTimes(1);
      expect(
        promotionUtilsMock.getPromotionByProductAndBranch,
      ).toHaveBeenCalledWith(targetMenu.date, branch.id, normalProduct.id);
    });
  });

  // Menu with 3 menu items for bulk lock and bulk delete
  const buildMenuWithItems = () => {
    const firstItem = {
      slug: 'first-item-slug',
      product: limitProduct,
      isLocked: false,
    } as MenuItem;
    const secondItem = {
      slug: 'second-item-slug',
      product: normalProduct,
      isLocked: false,
    } as MenuItem;
    const otherItem = {
      slug: 'other-item-slug',
      product: extraProduct,
      isLocked: false,
    } as MenuItem;
    const menu = {
      id: 'menu-id',
      slug: 'menu-slug',
      branch,
      menuItems: [firstItem, secondItem, otherItem],
    } as Menu;
    return { menu, firstItem, secondItem, otherItem };
  };

  describe('Bulk lock menu items', () => {
    it('should throw if menu is not found', async () => {
      menuRepositoryMock.findOne.mockReturnValue(null);

      await expect(
        service.bulkLockMenuItems('menu-slug', {
          menuItemSlugs: ['first-item-slug'],
          isLocked: true,
        }),
      ).rejects.toThrow(MenuValidation.MENU_NOT_FOUND.message);
    });

    it('should throw with the missing slugs if some menu items are not in the menu', async () => {
      const { menu, firstItem } = buildMenuWithItems();
      menuRepositoryMock.findOne.mockReturnValue(menu);
      const manager = mockTransactionManager();

      await expect(
        service.bulkLockMenuItems(menu.slug, {
          menuItemSlugs: ['first-item-slug', 'item-of-other-menu-slug'],
          isLocked: true,
        }),
      ).rejects.toThrow(
        `${MenuValidation.MENU_ITEMS_NOT_IN_MENU.message}: item-of-other-menu-slug`,
      );
      // All or nothing
      expect(firstItem.isLocked).toBe(false);
      expect(manager.save).not.toHaveBeenCalled();
    });

    it('should lock only the given menu items of the menu', async () => {
      const { menu, firstItem, secondItem, otherItem } = buildMenuWithItems();
      menuRepositoryMock.findOne.mockReturnValue(menu);
      const manager = mockTransactionManager();

      const result = await service.bulkLockMenuItems(menu.slug, {
        // Duplicated slug is counted once
        menuItemSlugs: [
          'first-item-slug',
          'second-item-slug',
          'first-item-slug',
        ],
        isLocked: true,
      });

      expect(menuRepositoryMock.findOne).toHaveBeenCalledWith({
        where: { slug: menu.slug },
        relations: ['menuItems.product', 'menuItems.promotion'],
      });
      expect(manager.save).toHaveBeenCalledWith([firstItem, secondItem]);
      expect(firstItem.isLocked).toBe(true);
      expect(secondItem.isLocked).toBe(true);
      expect(otherItem.isLocked).toBe(false);
      expect(result).toEqual([firstItem, secondItem]);
    });

    it('should unlock the given menu items', async () => {
      const { menu, firstItem } = buildMenuWithItems();
      firstItem.isLocked = true;
      menuRepositoryMock.findOne.mockReturnValue(menu);
      const manager = mockTransactionManager();

      await service.bulkLockMenuItems(menu.slug, {
        menuItemSlugs: ['first-item-slug'],
        isLocked: false,
      });

      expect(manager.save).toHaveBeenCalledWith([firstItem]);
      expect(firstItem.isLocked).toBe(false);
    });

    it('should throw if saving menu items fails', async () => {
      const { menu } = buildMenuWithItems();
      menuRepositoryMock.findOne.mockReturnValue(menu);
      const manager = mockTransactionManager();
      manager.save.mockRejectedValue(new Error('Database error'));

      await expect(
        service.bulkLockMenuItems(menu.slug, {
          menuItemSlugs: ['first-item-slug'],
          isLocked: true,
        }),
      ).rejects.toThrow(MenuValidation.LOCK_MENU_ITEMS_FAILED.message);
    });
  });

  describe('Bulk delete menu items', () => {
    it('should throw if menu is not found', async () => {
      menuRepositoryMock.findOne.mockReturnValue(null);

      await expect(
        service.bulkDeleteMenuItems('menu-slug', {
          menuItemSlugs: ['first-item-slug'],
        }),
      ).rejects.toThrow(MenuValidation.MENU_NOT_FOUND.message);
    });

    it('should not delete anything if some menu items are not in the menu', async () => {
      const { menu } = buildMenuWithItems();
      menuRepositoryMock.findOne.mockReturnValue(menu);
      const manager = mockTransactionManager();

      await expect(
        service.bulkDeleteMenuItems(menu.slug, {
          menuItemSlugs: ['first-item-slug', 'item-of-other-menu-slug'],
        }),
      ).rejects.toThrow(
        `${MenuValidation.MENU_ITEMS_NOT_IN_MENU.message}: item-of-other-menu-slug`,
      );
      expect(manager.remove).not.toHaveBeenCalled();
    });

    it('should delete only the given menu items of the menu', async () => {
      const { menu, firstItem, otherItem } = buildMenuWithItems();
      menuRepositoryMock.findOne.mockReturnValue(menu);
      const manager = mockTransactionManager();

      await service.bulkDeleteMenuItems(menu.slug, {
        menuItemSlugs: [
          'other-item-slug',
          'first-item-slug',
          'other-item-slug',
        ],
      });

      expect(manager.remove).toHaveBeenCalledTimes(1);
      expect(manager.remove).toHaveBeenCalledWith([otherItem, firstItem]);
    });

    it('should throw if deleting menu items fails', async () => {
      const { menu } = buildMenuWithItems();
      menuRepositoryMock.findOne.mockReturnValue(menu);
      const manager = mockTransactionManager();
      manager.remove.mockRejectedValue(new Error('Database error'));

      await expect(
        service.bulkDeleteMenuItems(menu.slug, {
          menuItemSlugs: ['first-item-slug'],
        }),
      ).rejects.toThrow(MenuValidation.DELETE_MENU_ITEMS_FAILED.message);
    });
  });
});
