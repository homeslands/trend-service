import { MigrationInterface, QueryRunner } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { getRandomString } from 'src/helper';

// Add the WAITER role with the same permissions as STAFF.
// RoleScheduler also creates missing roles on boot, so the role may already
// exist: reuse it and copy only the permissions it does not have yet.
export class AddWaiterRole1794471846020 implements MigrationInterface {
  name = 'AddWaiterRole1794471846020';

  private readonly ROLE_TABLE = 'role_tbl';
  private readonly PERMISSION_TABLE = 'permission_tbl';
  private readonly WAITER = 'WAITER';
  private readonly STAFF = 'STAFF';

  public async up(queryRunner: QueryRunner): Promise<void> {
    let waiterId = await this.getRoleId(queryRunner, this.WAITER);
    if (!waiterId) {
      waiterId = uuidv4();
      await queryRunner.query(
        `INSERT INTO ${this.ROLE_TABLE} (id_column, slug_column, name_column, description_column) VALUES (?, ?, ?, ?)`,
        [waiterId, getRandomString(), this.WAITER, this.WAITER],
      );
    }

    const staffId = await this.getRoleId(queryRunner, this.STAFF);
    if (!staffId) return;

    // Authorities STAFF has that WAITER does not have yet
    const rows: { authorityId: string }[] = await queryRunner.query(
      `SELECT s.authority_column AS authorityId
       FROM ${this.PERMISSION_TABLE} s
       WHERE s.role_column = ?
         AND s.authority_column IS NOT NULL
         AND s.deleted_at_column IS NULL
         AND NOT EXISTS (
           SELECT 1 FROM ${this.PERMISSION_TABLE} w
           WHERE w.role_column = ?
             AND w.authority_column = s.authority_column
             AND w.deleted_at_column IS NULL
         )`,
      [staffId, waiterId],
    );

    for (const row of rows) {
      await queryRunner.query(
        `INSERT INTO ${this.PERMISSION_TABLE} (id_column, slug_column, role_column, authority_column) VALUES (?, ?, ?, ?)`,
        [uuidv4(), getRandomString(), waiterId, row.authorityId],
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    const waiterId = await this.getRoleId(queryRunner, this.WAITER);
    if (!waiterId) return;

    await queryRunner.query(
      `DELETE FROM ${this.PERMISSION_TABLE} WHERE role_column = ?`,
      [waiterId],
    );
    // Fails on the user foreign key while users still hold this role:
    // move them to another role first
    await queryRunner.query(
      `DELETE FROM ${this.ROLE_TABLE} WHERE id_column = ?`,
      [waiterId],
    );
  }

  // No deleted_at filter: name_column is unique even for soft-deleted rows
  private async getRoleId(
    queryRunner: QueryRunner,
    name: string,
  ): Promise<string | null> {
    const rows: { id: string }[] = await queryRunner.query(
      `SELECT id_column AS id FROM ${this.ROLE_TABLE} WHERE name_column = ? LIMIT 1`,
      [name],
    );
    return rows[0]?.id ?? null;
  }
}
