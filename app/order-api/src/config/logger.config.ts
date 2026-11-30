import { createLogger, format, transports } from 'winston';
import { utilities as nestWinstonModuleUtilities } from 'nest-winston';
import { DatabaseTransport } from 'src/logger/database.transport';
import { DataSource } from 'typeorm';
import { OpenTelemetryTransportV3 } from '@opentelemetry/winston-transport';

export const createWinstonLogger = (dataSource: DataSource) => {
  return createLogger({
    // Chua tung dat level nen winston mac dinh 'info' va bo qua debug.
    // Giu nguyen mac dinh do, nhung cho bat bang LOG_LEVEL=debug khi can
    // truy vet vao/ra cua tung method (xem LogMethod decorator).
    level: process.env.LOG_LEVEL ?? 'info',
    format: format.combine(format.timestamp(), format.json()),
    transports: [
      new transports.Console({
        format: format.combine(
          format.timestamp(),
          nestWinstonModuleUtilities.format.nestLike(),
        ),
      }),
      new DatabaseTransport(dataSource),
      new OpenTelemetryTransportV3(),
    ],
  });
};
