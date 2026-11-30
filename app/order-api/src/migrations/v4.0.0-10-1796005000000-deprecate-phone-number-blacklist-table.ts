import { MigrationInterface, QueryRunner } from 'typeorm';

// Buoc 9.7 (sau dong bo mono): `phone_number_blacklist_tbl` cua mono TRE-483
// roi trend_db - doi ten `_deprecated_*`, xoa that o giai doan 10 (buoc 10.3).
//
// Bang do mono prod tao tu tag v7.1.0, nen co tren moi ban sao trend_db lay tu
// prod mono sau moc do. trend khong dung no: dang ky / xoa tai khoan va
// blacklist SDT chi o shared-user (D5), trend khong co entity hay truy van nao
// tren bang. shared_user_db co ban sao cung du lieu va la noi duy nhat doc /
// ghi. Bang chua hash SDT cua tai khoan da xoa, nen khong de lai ban thua.
//
// DB dung tu dau (dev, test) khong co bang: `up` / `down` bo qua. Khong co
// khoa ngoai nao tro vao hay di ra tu bang nay.

const TABLE = 'phone_number_blacklist_tbl';
const PREFIX = '_deprecated_';

export class DeprecatePhoneNumberBlacklistTable1796005000000
  implements MigrationInterface
{
  name = 'DeprecatePhoneNumberBlacklistTable1796005000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    if (!(await this.hasOnly(queryRunner, TABLE, `${PREFIX}${TABLE}`))) return;
    await queryRunner.query(
      `RENAME TABLE \`${TABLE}\` TO \`${PREFIX}${TABLE}\``,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    if (!(await this.hasOnly(queryRunner, `${PREFIX}${TABLE}`, TABLE))) return;
    await queryRunner.query(
      `RENAME TABLE \`${PREFIX}${TABLE}\` TO \`${TABLE}\``,
    );
  }

  /** `from` co, `to` chua co => doi; `from` da het => bo qua; co ca hai => nem. */
  private async hasOnly(
    queryRunner: QueryRunner,
    from: string,
    to: string,
  ): Promise<boolean> {
    const hasFrom = await queryRunner.hasTable(from);
    const hasTo = await queryRunner.hasTable(to);
    if (hasFrom && hasTo) throw new Error(`Co ca bang ${from} lan ${to}`);
    return hasFrom;
  }
}
