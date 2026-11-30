import { Test, TestingModule } from '@nestjs/testing';
import { MenuItemService } from './menu-item.service';
import { getRepositoryToken } from '@nestjs/typeorm';
import { MenuItem } from './menu-item.entity';
import { repositoryMockFactory } from 'src/test-utils/repository-mock.factory';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { MAPPER_MODULE_PROVIDER } from 'src/app/app.constants';
import { mapperMockFactory } from 'src/test-utils/mapper-mock.factory';
import { Product } from 'src/product/product.entity';
import { Menu } from 'src/menu/menu.entity';
import { Catalog } from 'src/catalog/catalog.entity';
import { PromotionUtils } from 'src/promotion/promotion.utils';
import { Promotion } from 'src/promotion/promotion.entity';
import { ApplicablePromotion } from 'src/applicable-promotion/applicable-promotion.entity';
import { ProductChefArea } from 'src/product-chef-area/product-chef-area.entity';
import { MockType } from 'src/test-utils/repository-mock.factory';
import { Repository } from 'typeorm';
import { MenuValidation } from 'src/menu/menu.validation';
import { MenuItemValidation } from './menu-item.validation';

describe('MenuItemService', () => {
  let service: MenuItemService;
  let menuItemRepositoryMock: MockType<Repository<MenuItem>>;
  let menuRepositoryMock: MockType<Repository<Menu>>;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MenuItemService,
        PromotionUtils,
        {
          provide: getRepositoryToken(MenuItem),
          useFactory: repositoryMockFactory,
        },
        {
          provide: getRepositoryToken(ProductChefArea),
          useFactory: repositoryMockFactory,
        },
        {
          provide: getRepositoryToken(ApplicablePromotion),
          useFactory: repositoryMockFactory,
        },
        {
          provide: getRepositoryToken(Promotion),
          useFactory: repositoryMockFactory,
        },
        {
          provide: getRepositoryToken(Menu),
          useFactory: repositoryMockFactory,
        },
        {
          provide: getRepositoryToken(Catalog),
          useFactory: repositoryMockFactory,
        },
        {
          provide: getRepositoryToken(Product),
          useFactory: repositoryMockFactory,
        },
        {
          provide: WINSTON_MODULE_NEST_PROVIDER,
          useValue: console, // Mock logger (or a custom mock)
        },
        {
          provide: MAPPER_MODULE_PROVIDER,
          useFactory: mapperMockFactory,
        },
      ],
    }).compile();

    service = module.get<MenuItemService>(MenuItemService);
    menuItemRepositoryMock = module.get(getRepositoryToken(MenuItem));
    menuRepositoryMock = module.get(getRepositoryToken(Menu));
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  // Menu with 3 menu items for bulk lock and bulk remove
  const buildMenuWithItems = () => {
    const firstItem = {
      slug: 'first-item-slug',
      product: { id: 'first-product-id' },
      isLocked: false,
    } as MenuItem;
    const secondItem = {
      slug: 'second-item-slug',
      product: { id: 'second-product-id' },
      isLocked: false,
    } as MenuItem;
    const otherItem = {
      slug: 'other-item-slug',
      product: { id: 'other-product-id' },
      isLocked: false,
    } as MenuItem;
    const menu = {
      id: 'menu-id',
      slug: 'menu-slug',
      menuItems: [firstItem, secondItem, otherItem],
    } as Menu;
    return { menu, firstItem, secondItem, otherItem };
  };

  describe('Bulk lock menu items', () => {
    it('should throw if menu is not found', async () => {
      menuRepositoryMock.findOne.mockReturnValue(null);

      await expect(
        service.bulkLock({
          menuSlug: 'menu-slug',
          menuItemSlugs: ['first-item-slug'],
          isLocked: true,
        }),
      ).rejects.toThrow(MenuValidation.MENU_NOT_FOUND.message);
    });

    it('should throw with the missing slugs if some menu items are not in the menu', async () => {
      const { menu, firstItem } = buildMenuWithItems();
      menuRepositoryMock.findOne.mockReturnValue(menu);

      await expect(
        service.bulkLock({
          menuSlug: menu.slug,
          menuItemSlugs: ['first-item-slug', 'item-of-other-menu-slug'],
          isLocked: true,
        }),
      ).rejects.toThrow(
        `${MenuItemValidation.MENU_ITEMS_NOT_IN_MENU.message}: item-of-other-menu-slug`,
      );
      // All or nothing
      expect(firstItem.isLocked).toBe(false);
      expect(menuItemRepositoryMock.save).not.toHaveBeenCalled();
    });

    it('should lock only the given menu items of the menu', async () => {
      const { menu, firstItem, secondItem, otherItem } = buildMenuWithItems();
      menuRepositoryMock.findOne.mockReturnValue(menu);

      const result = await service.bulkLock({
        menuSlug: menu.slug,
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
      expect(menuItemRepositoryMock.save).toHaveBeenCalledTimes(1);
      expect(menuItemRepositoryMock.save).toHaveBeenCalledWith([
        firstItem,
        secondItem,
      ]);
      expect(firstItem.isLocked).toBe(true);
      expect(secondItem.isLocked).toBe(true);
      expect(otherItem.isLocked).toBe(false);
      expect(result).toEqual([firstItem, secondItem]);
    });

    it('should unlock the given menu items', async () => {
      const { menu, firstItem } = buildMenuWithItems();
      firstItem.isLocked = true;
      menuRepositoryMock.findOne.mockReturnValue(menu);

      await service.bulkLock({
        menuSlug: menu.slug,
        menuItemSlugs: ['first-item-slug'],
        isLocked: false,
      });

      expect(menuItemRepositoryMock.save).toHaveBeenCalledWith([firstItem]);
      expect(firstItem.isLocked).toBe(false);
    });

    it('should throw if saving menu items fails', async () => {
      const { menu } = buildMenuWithItems();
      menuRepositoryMock.findOne.mockReturnValue(menu);
      menuItemRepositoryMock.save.mockImplementation(() =>
        Promise.reject(new Error('Database error')),
      );

      await expect(
        service.bulkLock({
          menuSlug: menu.slug,
          menuItemSlugs: ['first-item-slug'],
          isLocked: true,
        }),
      ).rejects.toThrow(MenuItemValidation.LOCK_MENU_ITEMS_FAILED.message);
    });
  });

  describe('Bulk remove menu items', () => {
    it('should throw if menu is not found', async () => {
      menuRepositoryMock.findOne.mockReturnValue(null);

      await expect(
        service.bulkRemove({
          menuSlug: 'menu-slug',
          menuItemSlugs: ['first-item-slug'],
        }),
      ).rejects.toThrow(MenuValidation.MENU_NOT_FOUND.message);
    });

    it('should not remove anything if some menu items are not in the menu', async () => {
      const { menu } = buildMenuWithItems();
      menuRepositoryMock.findOne.mockReturnValue(menu);

      await expect(
        service.bulkRemove({
          menuSlug: menu.slug,
          menuItemSlugs: ['first-item-slug', 'item-of-other-menu-slug'],
        }),
      ).rejects.toThrow(
        `${MenuItemValidation.MENU_ITEMS_NOT_IN_MENU.message}: item-of-other-menu-slug`,
      );
      expect(menuItemRepositoryMock.remove).not.toHaveBeenCalled();
    });

    it('should remove only the given menu items of the menu', async () => {
      const { menu, firstItem, otherItem } = buildMenuWithItems();
      menuRepositoryMock.findOne.mockReturnValue(menu);

      await service.bulkRemove({
        menuSlug: menu.slug,
        menuItemSlugs: [
          'other-item-slug',
          'first-item-slug',
          'other-item-slug',
        ],
      });

      expect(menuItemRepositoryMock.remove).toHaveBeenCalledTimes(1);
      expect(menuItemRepositoryMock.remove).toHaveBeenCalledWith([
        otherItem,
        firstItem,
      ]);
    });

    it('should throw if removing menu items fails', async () => {
      const { menu } = buildMenuWithItems();
      menuRepositoryMock.findOne.mockReturnValue(menu);
      menuItemRepositoryMock.remove.mockImplementation(() =>
        Promise.reject(new Error('Database error')),
      );

      await expect(
        service.bulkRemove({
          menuSlug: menu.slug,
          menuItemSlugs: ['first-item-slug'],
        }),
      ).rejects.toThrow(MenuItemValidation.DELETE_MENU_ITEMS_FAILED.message);
    });
  });
});
