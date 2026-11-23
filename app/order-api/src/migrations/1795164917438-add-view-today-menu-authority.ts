import { MigrationInterface, QueryRunner } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { getRandomString } from 'src/helper';

// Add the VIEW_TODAY_MENU authority (view today's menu only) to the existing
// MENU_MANAGEMENT group, so it can be toggled per role on the role detail page.
// Super admin is granted every authority by RoleScheduler on boot.
export class AddViewTodayMenuAuthority1795164917438
  implements MigrationInterface
{
  name = 'AddViewTodayMenuAuthority1795164917438';

  private readonly AUTHORITY_GROUP_TABLE = 'authority_group_tbl';
  private readonly AUTHORITY_TABLE = 'authority_tbl';
  private readonly PERMISSION_TABLE = 'permission_tbl';

  private readonly AUTHORITY_GROUP = {
    code: 'MENU_MANAGEMENT',
    // Same name as public/json/authorities.json
    name: 'Quản lý thưc đơn',
  };
  private readonly AUTHORITY = {
    code: 'VIEW_TODAY_MENU',
    name: 'Xem thực đơn hôm nay',
  };

  public async up(queryRunner: QueryRunner): Promise<void> {
    const authorityId = await this.getIdByCode(
      queryRunner,
      this.AUTHORITY_TABLE,
      this.AUTHORITY.code,
    );
    if (authorityId) return;

    // Reuse the MENU_MANAGEMENT group. It only misses on a new database, where
    // groups are seeded from authorities.json after the app boots: create it then.
    // AuthorityGroupScheduler skips existing codes and AuthorityScheduler adds
    // the other menu management authorities to it later.
    let groupId = await this.getIdByCode(
      queryRunner,
      this.AUTHORITY_GROUP_TABLE,
      this.AUTHORITY_GROUP.code,
    );
    if (!groupId) {
      groupId = uuidv4();
      await queryRunner.query(
        `INSERT INTO ${this.AUTHORITY_GROUP_TABLE} (id_column, slug_column, name_column, code_column) VALUES (?, ?, ?, ?)`,
        [
          groupId,
          getRandomString(),
          this.AUTHORITY_GROUP.name,
          this.AUTHORITY_GROUP.code,
        ],
      );
    }

    await queryRunner.query(
      `INSERT INTO ${this.AUTHORITY_TABLE} (id_column, slug_column, name_column, code_column, authority_group_column) VALUES (?, ?, ?, ?, ?)`,
      [
        uuidv4(),
        getRandomString(),
        this.AUTHORITY.name,
        this.AUTHORITY.code,
        groupId,
      ],
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const authorityId = await this.getIdByCode(
      queryRunner,
      this.AUTHORITY_TABLE,
      this.AUTHORITY.code,
    );
    if (!authorityId) return;

    // Remove the toggles granted to roles first (foreign key to authority)
    await queryRunner.query(
      `DELETE FROM ${this.PERMISSION_TABLE} WHERE authority_column = ?`,
      [authorityId],
    );
    await queryRunner.query(
      `DELETE FROM ${this.AUTHORITY_TABLE} WHERE id_column = ?`,
      [authorityId],
    );
    // Keep the group: the other menu management authorities still belong to it
  }

  // No deleted_at filter: code_column is unique even for soft-deleted rows
  private async getIdByCode(
    queryRunner: QueryRunner,
    table: string,
    code: string,
  ): Promise<string | null> {
    const rows: { id: string }[] = await queryRunner.query(
      `SELECT id_column AS id FROM ${table} WHERE code_column = ? LIMIT 1`,
      [code],
    );
    return rows[0]?.id ?? null;
  }
}
