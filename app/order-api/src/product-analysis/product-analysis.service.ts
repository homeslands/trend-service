import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { ProductAnalysis } from './product-analysis.entity';
import { Between, Repository } from 'typeorm';
import { WINSTON_MODULE_NEST_PROVIDER } from 'nest-winston';
import { InjectMapper } from '@automapper/nestjs';
import { Mapper } from '@automapper/core';
import {
  GetProductAnalysisQueryDto,
  ProductAnalysisQueryByBranchAndHourDto,
  ProductAnalysisQueryDto,
  ProductAnalysisResponseDto,
  RefreshSpecificRangeProductAnalysisQueryDto,
} from './product-analysis.dto';
import { Product } from 'src/product/product.entity';
import { ProductException } from 'src/product/product.exception';
import ProductValidation from 'src/product/product.validation';
import { BranchException } from 'src/branch/branch.exception';
import { BranchValidation } from 'src/branch/branch.validation';
import { Branch } from 'src/branch/branch.entity';
import { AppPaginatedResponseDto } from 'src/app/app.dto';
import { MenuItem } from 'src/menu-item/menu-item.entity';
import { Menu } from 'src/menu/menu.entity';
import { BranchResponseDto } from 'src/branch/branch.dto';
import moment from 'moment';
import { ProductAnalysisValidation } from './product-analysis.validation';
import { ProductAnalysisException } from './product-analysis.exception';
import {
  getSpecificProductAnalysisByHourAndBranchClause,
  getSpecificProductAnalysisClause,
} from './product-analysis.clause';
import * as _ from 'lodash';
import { TransactionManagerService } from 'src/db/transaction-manager.service';
import { ProductAnalysisUtils } from './product-analysis.utils';
import { plainToInstance } from 'class-transformer';
import {
  MAX_REFRESH_RANGE_IN_DAYS,
  ProductAnalysisTypeQuery,
} from './product-analysis.constants';
import { DistributeLockJobKey, QueueRegisterKey } from 'src/app/app.constants';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import Redlock from 'redlock';
import ExcelJS from 'exceljs';
import { FileService } from 'src/file/file.service';
import { guardOrphanRejections } from 'src/helper';
import { LogAllMethods } from 'src/helper/log-method.decorator';

@Injectable()
@LogAllMethods()
export class ProductAnalysisService {
  constructor(
    @InjectRepository(ProductAnalysis)
    private readonly productAnalysisRepository: Repository<ProductAnalysis>,
    @InjectRepository(Product)
    private readonly productRepository: Repository<Product>,
    @InjectRepository(MenuItem)
    private readonly menuItemRepository: Repository<MenuItem>,
    @InjectRepository(Menu)
    private readonly menuRepository: Repository<Menu>,
    @Inject(WINSTON_MODULE_NEST_PROVIDER)
    private readonly logger: Logger,
    @InjectMapper()
    private readonly mapper: Mapper,
    @InjectRepository(Branch)
    private readonly branchRepository: Repository<Branch>,
    private readonly transactionManagerService: TransactionManagerService,
    private readonly productAnalysisUtils: ProductAnalysisUtils,
    @InjectQueue(QueueRegisterKey.DISTRIBUTE_LOCK_JOB)
    private readonly distributeLockJobQueue: Queue,
    private readonly fileService: FileService,
  ) {}

  async getTopSellProductsByBranch(
    branchSlug: string,
    query: GetProductAnalysisQueryDto,
  ) {
    const context = `${ProductAnalysisService.name}.${this.getTopSellProductsByBranch.name}`;
    this.logger.log(`Get top sell products by branch ${branchSlug}`, context);

    const branch = await this.branchRepository.findOne({
      where: {
        slug: branchSlug,
      },
    });
    if (!branch) throw new BranchException(BranchValidation.BRANCH_NOT_FOUND);

    if (query.type === ProductAnalysisTypeQuery.HOUR) {
      if (!query.startDate || !query.endDate) {
        throw new ProductAnalysisException(
          ProductAnalysisValidation.START_DATE_AND_END_DATE_REQUIRED,
        );
      }

      const startDateQuery = moment(query.startDate).format(
        'YYYY-MM-DD HH:mm:ss',
      );
      const endDateQuery = moment(query.endDate).format('YYYY-MM-DD HH:mm:ss');

      const results: any[] = await this.productAnalysisRepository.query(
        getSpecificProductAnalysisByHourAndBranchClause,
        [startDateQuery, endDateQuery, branch.id],
      );

      const productAnalysisQueryDto = plainToInstance(
        ProductAnalysisQueryByBranchAndHourDto,
        results,
      );

      const productAnalysisResponseDto: ProductAnalysisResponseDto[] =
        await Promise.all(
          productAnalysisQueryDto.map(async (productAnalysisQueryDtoItem) => {
            const productAnalysis = this.mapper.map(
              productAnalysisQueryDtoItem,
              ProductAnalysisQueryByBranchAndHourDto,
              ProductAnalysis,
            );

            const product = await this.productRepository.findOne({
              where: {
                id: productAnalysisQueryDtoItem.productId,
              },
              relations: ['catalog', 'variants.size'],
            });

            productAnalysis.product = product;
            productAnalysis.branch = branch;

            return this.mapper.map(
              productAnalysis,
              ProductAnalysis,
              ProductAnalysisResponseDto,
            );
          }),
        );

      const total = productAnalysisResponseDto.length;

      let resultsDto: ProductAnalysisResponseDto[] = [];

      if (query.hasPaging) {
        resultsDto = productAnalysisResponseDto.slice(
          (query.page - 1) * query.size,
          query.page * query.size,
        );
      } else {
        resultsDto = productAnalysisResponseDto;
      }

      return await this.getPaginatedResults(resultsDto, query, total);
    } else {
      let startDateQuery = null;
      let endDateQuery = null;

      if (query.type === ProductAnalysisTypeQuery.DAY) {
        startDateQuery = moment(query.startDate).startOf('day').toDate();
        endDateQuery = moment(query.endDate).endOf('day').toDate();
      } else if (query.type === ProductAnalysisTypeQuery.MONTH) {
        startDateQuery = moment(query.startDate).startOf('month').toDate();
        endDateQuery = moment(query.endDate).endOf('month').toDate();
      } else if (query.type === ProductAnalysisTypeQuery.YEAR) {
        startDateQuery = moment(query.startDate).startOf('year').toDate();
        endDateQuery = moment(query.endDate).endOf('year').toDate();
      }

      const queryBuilder = this.productAnalysisRepository
        .createQueryBuilder('pa')
        .select('pa.product', 'productId')
        .addSelect('pa.branch', 'branchId')
        .addSelect('SUM(pa.totalQuantity)', 'totalProducts')
        .where('pa.branch = :branchId', { branchId: branch.id });

      if (query.startDate && query.endDate) {
        queryBuilder.andWhere('pa.orderDate BETWEEN :startDate AND :endDate', {
          startDate: startDateQuery,
          endDate: endDateQuery,
        });
      } else if (query.startDate) {
        queryBuilder.andWhere('pa.orderDate >= :startDate', {
          startDate: startDateQuery,
        });
      } else if (query.endDate) {
        queryBuilder.andWhere('pa.orderDate <= :endDate', {
          endDate: endDateQuery,
        });
      }

      queryBuilder
        .groupBy('pa.product')
        .addGroupBy('pa.branch')
        .orderBy('totalProducts', 'DESC');

      const total = await queryBuilder.getCount();

      if (query.hasPaging)
        queryBuilder.take(query.size).skip((query.page - 1) * query.size);

      const results: ProductAnalysisQueryDto[] =
        await queryBuilder.getRawMany();

      const productAnalyses: ProductAnalysisResponseDto[] = await Promise.all(
        results.map(async (item) => {
          const product = await this.productRepository.findOne({
            where: {
              id: item.productId,
            },
            relations: ['catalog', 'variants.size'],
          });
          if (!product)
            throw new ProductException(ProductValidation.PRODUCT_NOT_FOUND);
          const productAnalysis = this.mapper.map(
            item,
            ProductAnalysisQueryDto,
            ProductAnalysis,
          );

          const branch = await this.branchRepository.findOne({
            where: { id: item.branchId },
          });
          if (!branch)
            throw new BranchException(BranchValidation.BRANCH_NOT_FOUND);
          productAnalysis.product = product;
          productAnalysis.branch = branch;

          const productAnalysisDto = this.mapper.map(
            productAnalysis,
            ProductAnalysis,
            ProductAnalysisResponseDto,
          );

          const branchesDto = await this.getBranchesListByProduct(product);
          productAnalysisDto.branches = branchesDto;

          return productAnalysisDto;
        }),
      );

      return await this.getPaginatedResults(productAnalyses, query, total);
    }
  }

  async getTopSellProducts(query: GetProductAnalysisQueryDto) {
    // Get top 10 products that are the best seller in all branch
    const queryBuilder = this.productAnalysisRepository
      .createQueryBuilder('pa')
      .select('pa.product', 'productId')
      .addSelect('SUM(pa.totalQuantity)', 'totalProducts')
      .groupBy('pa.product')
      .orderBy('totalProducts', 'DESC');

    const total = await queryBuilder.getCount();

    if (query.hasPaging)
      queryBuilder.take(query.size).skip((query.page - 1) * query.size);

    const results: ProductAnalysisQueryDto[] = await queryBuilder.getRawMany();

    const productAnalyses: ProductAnalysisResponseDto[] = await Promise.all(
      results.map(async (item) => {
        const product = await this.productRepository.findOne({
          where: {
            id: item.productId,
          },
          relations: ['catalog', 'variants.size'],
        });
        if (!product)
          throw new ProductException(ProductValidation.PRODUCT_NOT_FOUND);
        const productAnalysis = this.mapper.map(
          item,
          ProductAnalysisQueryDto,
          ProductAnalysis,
        );
        productAnalysis.product = product;

        const productAnalysisDto = this.mapper.map(
          productAnalysis,
          ProductAnalysis,
          ProductAnalysisResponseDto,
        );
        return productAnalysisDto;
      }),
    );

    return await this.getPaginatedResults(productAnalyses, query, total);
  }

  private async getPaginatedResults(
    productAnalysesDto: ProductAnalysisResponseDto[],
    query: GetProductAnalysisQueryDto,
    total: number,
  ) {
    // const total = productAnalysesDto.length;
    const page = query.hasPaging ? query.page : 1;
    const pageSize = query.hasPaging ? query.size : total;

    // Calculate total pages
    const totalPages = Math.ceil(total / pageSize);
    // Determine hasNext and hasPrevious
    const hasNext = query.page < totalPages;
    const hasPrevious = query.page > 1;

    return {
      hasNext: hasNext,
      hasPrevios: hasPrevious,
      items: productAnalysesDto,
      total,
      page,
      pageSize,
      totalPages,
    } as AppPaginatedResponseDto<ProductAnalysisResponseDto>;
  }

  private async getBranchesListByProduct(
    product: Product,
  ): Promise<BranchResponseDto[]> {
    const menuItems = await this.menuItemRepository.find({
      where: {
        product: { id: product.id },
      },
    });

    const currentDate = new Date();
    currentDate.setHours(7, 0, 0, 0);
    const branches: Branch[] = [];
    for (const menuItem of menuItems) {
      const menu = await this.menuRepository.findOne({
        where: {
          menuItems: { id: menuItem.id },
          date: currentDate,
        },
        relations: ['branch'],
      });

      if (menu && menu?.branch) {
        branches.push(menu.branch);
      }
    }
    const branchesDto = this.mapper.mapArray(
      branches,
      Branch,
      BranchResponseDto,
    );

    return branchesDto;
  }

  async refreshProductAnalysisInSpecificTimeRange(
    requestData: RefreshSpecificRangeProductAnalysisQueryDto,
  ) {
    const context = `${ProductAnalysisService.name}.${this.refreshProductAnalysisInSpecificTimeRange.name}`;

    this.denyRefreshProductAnalysisManuallyInTimeAutoRefresh();

    if (requestData.startDate.getTime() > requestData.endDate.getTime()) {
      this.logger.warn(
        ProductAnalysisValidation.START_DATE_ONLY_SMALLER_OR_EQUAL_END_DATE
          .message,
        context,
      );
      throw new ProductAnalysisException(
        ProductAnalysisValidation.START_DATE_ONLY_SMALLER_OR_EQUAL_END_DATE,
      );
    }

    // Endpoint nay la @Public() va truoc day nhan khoang ngay BAT KY. Chi phi
    // cua no tang theo do dai khoang (mot promise cho tung ngay x tung san
    // pham), nen mot request voi startDate tu nam 2020 la du lam can pool
    // MySQL va day heap len tran. Chan tai nguon thay vi cho timeout.
    const rangeInDays = moment(requestData.endDate).diff(
      moment(requestData.startDate),
      'days',
    );
    if (rangeInDays > MAX_REFRESH_RANGE_IN_DAYS) {
      this.logger.warn(
        `${ProductAnalysisValidation.REFRESH_RANGE_EXCEED_MAX_DAYS.message} (requested ${rangeInDays} days)`,
        context,
      );
      throw new ProductAnalysisException(
        ProductAnalysisValidation.REFRESH_RANGE_EXCEED_MAX_DAYS,
      );
    }

    this.logger.log(
      `Start refreshing product analysis from ${requestData.startDate} to ${requestData.endDate}`,
      context,
    );

    const client = await this.distributeLockJobQueue.client;
    const redlock = new Redlock([client]);
    const key = DistributeLockJobKey.REFRESH_PRODUCT_ANALYSIS;
    const ttl = 1000 * 30; // 30 seconds
    const resource = [key];
    let lock: any = null;

    try {
      lock = await redlock.acquire(resource, ttl);
      this.logger.log(
        `Lock success for product analysis refresh in specific time range`,
        context,
      );

      const startQuery = moment(requestData.startDate).format('YYYY-MM-DD');
      const endQuery = moment(requestData.endDate)
        .add(1, 'days')
        .format('YYYY-MM-DD');

      const startDate = new Date(requestData.startDate);
      startDate.setHours(7, 0, 0, 0);
      const endDate = new Date(requestData.endDate);
      endDate.setHours(7, 0, 0, 0);

      const params = [startQuery, endQuery];
      const results: any[] = await this.productAnalysisRepository.query(
        getSpecificProductAnalysisClause,
        params,
      );
      const productAnalysisQueryDtos = plainToInstance(
        ProductAnalysisQueryDto,
        results,
      );
      // const filledZeroProductAnalysis =
      //   await this.productAnalysisUtils.fillZeroProductAnalysis(
      //     results,
      //     false,
      //     startDate,
      //     endDate,
      //   );

      const groupedProductAnalysisByProduct: ProductAnalysisQueryDto[][] =
        this.productAnalysisUtils.groupProductAnalysisByProduct(
          productAnalysisQueryDtos,
        );

      const updateProducts: Product[] = [];
      const productAnalysesPromise = groupedProductAnalysisByProduct.map(
        async (groupedItem) => {
          const product = await this.productRepository.findOne({
            where: {
              id: _.first(groupedItem).productId,
            },
          });
          // if (!product)
          //   throw new ProductException(ProductValidation.PRODUCT_NOT_FOUND);
          if (!product) return [];

          let newTotalSaleQuantity = product.saleQuantityHistory;
          const oldTotalSaleQuantity = product.saleQuantityHistory;

          const hasProductAnalysesByProduct: ProductAnalysis[] =
            await this.productAnalysisRepository.find({
              where: {
                product: { id: product.id },
                orderDate: Between(startDate, endDate),
              },
              relations: ['branch', 'product'],
            });

          const productAnalysesByProductPromise = groupedItem.map(
            async (item) => {
              const branch = await this.branchRepository.findOne({
                where: { id: item.branchId },
              });
              // if (!branch)
              //   throw new BranchException(BranchValidation.BRANCH_NOT_FOUND);
              if (!branch) return null;

              const existedProductAnalysis = hasProductAnalysesByProduct.find(
                (hasItem) =>
                  hasItem.product.id === item.productId &&
                  hasItem.branch.id === item.branchId &&
                  moment(item.orderDate).add(7, 'hours').toDate().getTime() ===
                    new Date(hasItem.orderDate).getTime(),
                // add 7 hours because mapper ProductAnalysisQueryDto to ProductAnalysis
              );

              if (existedProductAnalysis) {
                if (
                  existedProductAnalysis.totalQuantity !== item.totalProducts
                ) {
                  // update sale quantity in product
                  newTotalSaleQuantity -= existedProductAnalysis.totalQuantity; // subtract old total quantity
                  newTotalSaleQuantity += item.totalProducts; // add new total quantity

                  // update product analysis
                  Object.assign(existedProductAnalysis, {
                    totalQuantity: item.totalProducts,
                  });
                  return existedProductAnalysis;
                }
              } else {
                const pa = this.mapper.map(
                  item,
                  ProductAnalysisQueryDto,
                  ProductAnalysis,
                );
                newTotalSaleQuantity += pa.totalQuantity;
                pa.branch = branch;
                pa.product = product;
                return pa;
              }
            },
          );
          // Khong de promise nao mo coi trong khoang cho Promise.all ben duoi.
          guardOrphanRejections(productAnalysesByProductPromise);

          const productAnalysesByProduct = await Promise.all(
            productAnalysesByProductPromise,
          );

          if (newTotalSaleQuantity !== oldTotalSaleQuantity) {
            product.saleQuantityHistory = newTotalSaleQuantity;
            updateProducts.push(product);
          }

          return productAnalysesByProduct;
        },
      );
      // Khong de promise nao mo coi trong khoang cho Promise.all ben duoi.
      guardOrphanRejections(productAnalysesPromise);

      await this.transactionManagerService.execute<void>(
        async (manager) => {
          const productAnalyses = await Promise.all(productAnalysesPromise);
          let productAnalysesArr: ProductAnalysis[] =
            _.flatten(productAnalyses);
          productAnalysesArr = productAnalysesArr.filter(Boolean);

          await manager.save(productAnalysesArr);
          // update product
          await manager.save(updateProducts);

          this.logger.log(
            `Product analysis from ${startQuery} to ${endQuery} updated`,
            context,
          );
        },
        () => {
          this.logger.log(`Refresh product analysis success`, context);
        },
        async (error) => {
          if (lock) {
            await lock.release();
            this.logger.log(
              `Lock released for product analysis refresh in specific time range`,
              context,
            );
          }
          this.logger.error(
            `Error when refresh product analysis: ${error.message}`,
            error.stack,
            context,
          );
        },
      );

      if (lock) {
        await lock.release();
        this.logger.log(
          `Lock released for product analysis refresh in specific time range`,
          context,
        );
      }
    } catch (error) {
      if (lock) {
        await lock.release();
        this.logger.log(
          `Lock released for product analysis refresh in specific time range`,
          context,
        );
      }
      this.logger.error(
        `Error when acquire lock for product analysis refresh in specific time range`,
        error.stack,
        context,
      );
    }
  }

  denyRefreshProductAnalysisManuallyInTimeAutoRefresh() {
    const context = `${ProductAnalysisService.name}.${this.denyRefreshProductAnalysisManuallyInTimeAutoRefresh.name}`;
    const currentMoment = moment();
    const currentHour = currentMoment.hour();

    if (currentHour >= 0 && currentHour <= 2) {
      this.logger.error(
        ProductAnalysisValidation
          .CAN_NOT_REFRESH_PRODUCT_ANALYSIS_MANUALLY_FROM_0H_TO_2H.message,
        null,
        context,
      );
      throw new ProductAnalysisException(
        ProductAnalysisValidation.CAN_NOT_REFRESH_PRODUCT_ANALYSIS_MANUALLY_FROM_0H_TO_2H,
      );
    }
  }
  async exportProductRevenueExcel(
    branchSlug: string,
    query: GetProductAnalysisQueryDto,
  ) {
    const context = `${ProductAnalysisService.name}.${this.exportProductRevenueExcel.name}`;
    this.logger.log(
      `Start exporting product revenue to Excel for branch ${branchSlug}`,
      context,
    );

    const branch = await this.branchRepository.findOne({
      where: {
        slug: branchSlug,
      },
    });
    if (!branch) throw new BranchException(BranchValidation.BRANCH_NOT_FOUND);

    try {
      const isFormatDateHaveHour = query.type === ProductAnalysisTypeQuery.HOUR;

      const { items: productAnalyses } = await this.getTopSellProductsByBranch(
        branchSlug,
        { ...query, hasPaging: false },
      );

      const formatDate = (date: Date) =>
        isFormatDateHaveHour
          ? moment(date).format('DD/MM/YYYY HH:mm:ss')
          : moment(date).format('DD/MM/YYYY');

      const cellData: {
        cellPosition: string;
        value: string | number;
        type: string;
        style?: Partial<ExcelJS.Style>;
      }[] = [];

      cellData.push(
        {
          cellPosition: `B2`,
          value: branch.name.toString(),
          type: 'data',
        },
        {
          cellPosition: `B3`,
          value: branch.address,
          type: 'data',
        },
        {
          cellPosition: `B4`,
          value: query.startDate ? formatDate(query.startDate) : '',
          type: 'data',
        },
        {
          cellPosition: `B5`,
          value: query.endDate ? formatDate(query.endDate) : '',
          type: 'data',
        },
        {
          cellPosition: `B6`,
          value: formatDate(new Date()),
          type: 'data',
        },
      );

      // Add data rows
      let totalQuantity = 0;

      // Start from row 9 (below header row)
      let currentRow = 9;
      const cellStyle: Partial<ExcelJS.Style> = {
        border: {
          top: { style: 'thin' },
          left: { style: 'thin' },
          bottom: { style: 'thin' },
          right: { style: 'thin' },
        },
      };

      productAnalyses.forEach((productAnalysis, index) => {
        cellData.push(
          {
            cellPosition: `A${currentRow}`,
            value: (index + 1).toString(),
            type: 'data',
            style: cellStyle,
          },
          {
            cellPosition: `B${currentRow}`,
            value: productAnalysis.product?.name ?? 'N/A',
            type: 'data',
            style: cellStyle,
          },
          {
            cellPosition: `C${currentRow}`,
            value: productAnalysis.product?.catalog?.name ?? 'N/A',
            type: 'data',
            style: cellStyle,
          },
          {
            cellPosition: `D${currentRow}`,
            value: productAnalysis.totalQuantity,
            type: 'data',
            style: cellStyle,
          },
        );

        totalQuantity += productAnalysis.totalQuantity;
        currentRow++;
      });

      const totalRowStyle: Partial<ExcelJS.Style> = {
        font: { bold: true },
        fill: {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: 'e6e665' },
        },
        ...cellStyle,
      };
      cellData.push(
        {
          cellPosition: `A${currentRow}`,
          value: 'Tổng',
          type: 'data',
          style: totalRowStyle,
        },
        {
          cellPosition: `B${currentRow}`,
          value: '',
          type: 'data',
          style: totalRowStyle,
        },
        {
          cellPosition: `C${currentRow}`,
          value: '',
          type: 'data',
          style: totalRowStyle,
        },
        {
          cellPosition: `D${currentRow}`,
          value: totalQuantity,
          type: 'data',
          style: totalRowStyle,
        },
      );

      return this.fileService.generateExcelFile({
        filename: 'export-product-revenue.xlsx',
        cellData,
      });
    } catch (error) {
      this.logger.error(
        `Error when exporting product revenue to Excel: ${error.message}`,
        error.stack,
        context,
      );
      throw new ProductAnalysisException(
        ProductAnalysisValidation.EXPORT_PRODUCT_ANALYSIS_ERROR,
        error.message,
      );
    }
  }
}
