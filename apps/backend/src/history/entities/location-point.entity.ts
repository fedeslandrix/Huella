import {
  Column,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  type Relation,
  Unique,
} from 'typeorm';
import { DeviceEntity } from '../../devices/entities/device.entity.js';
import { RouteEntity } from './route.entity.js';

@Entity('location_points')
@Index(['routeId', 'ts'])
@Unique(['deviceId', 'ts'])
export class LocationPointEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'route_id', type: 'uuid' })
  routeId!: string;

  @Column({ name: 'device_id', type: 'uuid', nullable: true })
  deviceId!: string | null;

  @Column({ type: 'timestamptz' })
  ts!: Date;

  @Column({ type: 'double precision' })
  lat!: number;

  @Column({ type: 'double precision' })
  lon!: number;

  @Column({ type: 'real', nullable: true })
  hdop!: number | null;

  @Column({ type: 'varchar', length: 10, nullable: true })
  fix!: string | null;

  @Column({ name: 'battery_pct', type: 'smallint', nullable: true })
  batteryPct!: number | null;

  @ManyToOne(() => RouteEntity, (route) => route.points, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'route_id' })
  route!: Relation<RouteEntity>;

  @ManyToOne(() => DeviceEntity, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'device_id' })
  device!: Relation<DeviceEntity | null>;
}
