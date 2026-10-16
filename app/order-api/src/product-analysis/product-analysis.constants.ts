/**
 * Khoang ngay toi da cho mot lan refresh thu cong.
 *
 * `POST /product-analysis/refresh` la `@Public()`, nghia la bat ky ai cung goi
 * duoc, va khong he gioi han khoang ngay. Cau SQL cua no quet
 * `order_item_tbl` theo khoang yeu cau roi dung `.map(async)` tao mot promise
 * cho TUNG ngay x TUNG san pham, nen chi phi tang theo do dai khoang. Mot
 * request duy nhat voi startDate=2020-01-01 la du de vua lam can pool MySQL
 * vua day heap len tran - dung hai trieu chung cua su co.
 *
 * 31 ngay du cho moi nhu cau doi soat thuc te (refresh lai mot thang bao cao),
 * va co the chay nhieu lan lien tiep neu can khoang dai hon.
 */
export const MAX_REFRESH_RANGE_IN_DAYS = 31;

export enum ProductAnalysisTypeQuery {
  HOUR = 'hour',
  DAY = 'day',
  MONTH = 'month',
  YEAR = 'year',
}
