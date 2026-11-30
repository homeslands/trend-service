import { Test, TestingModule } from '@nestjs/testing';
import { MenuItemController } from './menu-item.controller';
import { MenuItemService } from './menu-item.service';
import { getRepositoryToken } from '@nestjs/typeorm';
import { MenuItem } from './menu-item.entity';
import { repositoryMockFactory } from 'src/test-utils/repository-mock.factory';
import { MAPPER_MODULE_PROVIDER } from 'src/app/app.constants';
import { mapperMockFactory } from 'src/test-utils/mapper-mock.factory';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { Menu } from 'src/menu/menu.entity';
import { Product } from 'src/product/product.entity';
import { Catalog } from 'src/catalog/catalog.entity';
import { PromotionUtils } from 'src/promotion/promotion.utils';
import { Promotion } from 'src/promotion/promotion.entity';
import { ApplicablePromotion } from 'src/applicable-promotion/applicable-promotion.entity';
import { ProductChefArea } from 'src/product-chef-area/product-chef-area.entity';
import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ROLES_KEY } from 'src/role/roles.decorator';
import { RoleEnum } from 'src/role/role.enum';

describe('MenuItemController', () => {
  let controller: MenuItemController;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      controllers: [MenuItemController],
      providers: [
        MenuItemService,
        PromotionUtils,
        {
          provide: getRepositoryToken(Promotion),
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
          provide: getRepositoryToken(MenuItem),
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
          provide: MAPPER_MODULE_PROVIDER,
          useFactory: mapperMockFactory,
        },
        {
          provide: WINSTON_MODULE_NEST_PROVIDER,
          useValue: console,
        },
      ],
    }).compile();

    controller = module.get<MenuItemController>(MenuItemController);
  });

  it('should be defined', () => {
    expect(controller).toBeDefined();
  });

  it.each(['bulkLock', 'bulkRemove'] as const)(
    'should only allow staff, waiter, manager, admin and super admin to call %s',
    (method) => {
      const roles = Reflect.getMetadata(
        ROLES_KEY,
        MenuItemController.prototype[method],
      );
      expect(roles).toEqual([
        RoleEnum.Staff,
        RoleEnum.Waiter,
        RoleEnum.Manager,
        RoleEnum.Admin,
        RoleEnum.SuperAdmin,
      ]);
    },
  );

  it.each([
    ['bulkLock', RequestMethod.PATCH, 'bulk/lock', 'update'],
    ['bulkRemove', RequestMethod.DELETE, 'bulk', 'remove'],
  ] as const)(
    'should map %s to its route before the :slug route',
    (method, requestMethod, path, slugMethod) => {
      const handler = MenuItemController.prototype[method];
      expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(requestMethod);
      expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe(path);
      // Routes are registered in declaration order
      const methods = Object.getOwnPropertyNames(MenuItemController.prototype);
      expect(methods.indexOf(method)).toBeLessThan(methods.indexOf(slugMethod));
    },
  );
});
