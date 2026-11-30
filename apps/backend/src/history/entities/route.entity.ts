import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { DeviceEntity } from '../../devices/entities/device.entity.js';
import { PetEntity } from '../../pets/entities/pet.entity.js';
import { LocationPointEntity } from './location-point.entity.js';

export type RouteStatus = 'open' | 'closed';

@Entity('routes')
@Index(['petId', 'startedAt'])
export class RouteEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'pet_id', type: 'uuid' })
  petId!: string;

  @Column({ name: 'device_id', type: 'uuid', nullable: true })
  deviceId!: string | null;

  @Column({ type: 'varchar', length: 16, default: 'open' })
  status!: RouteStatus;

  @Column({ name: 'started_at', type: 'timestamptz' })
  startedAt!: Date;

  @Column({ name: 'ended_at', type: 'timestamptz', nullable: true })
  endedAt!: Date | null;

  @Column({ name: 'last_point_at', type: 'timestamptz', nullable: true })
  lastPointAt!: Date | null;

  @Column({ name: 'distance_m', type: 'double precision', default: 0 })
  distanceM!: number;

  @Column({ name: 'duration_s', type: 'integer', default: 0 })
  durationS!: number;

  @Column({ name: 'point_count', type: 'integer', default: 0 })
  pointCount!: number;

  @Column({ name: 'start_lat', type: 'double precision', nullable: true })
  startLat!: number | null;

  @Column({ name: 'start_lon', type: 'double precision', nullable: true })
  startLon!: number | null;

  @Column({ name: 'end_lat', type: 'double precision', nullable: true })
  endLat!: number | null;

  @Column({ name: 'end_lon', type: 'double precision', nullable: true })
  endLon!: number | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @ManyToOne(() => PetEntity, (pet) => pet.routes, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'pet_id' })
  pet!: Relation<PetEntity>;

  @ManyToOne(() => DeviceEntity, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'device_id' })
  device!: Relation<DeviceEntity | null>;

  @OneToMany(() => LocationPointEntity, (point) => point.route)
  points!: Relation<LocationPointEntity[]>;
}
