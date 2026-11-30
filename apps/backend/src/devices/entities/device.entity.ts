import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToOne,
  PrimaryColumn,
  type Relation,
  UpdateDateColumn,
} from 'typeorm';
import { UserEntity } from '../../auth/entities/user.entity.js';
import { PetEntity } from '../../pets/entities/pet.entity.js';

@Entity('devices')
@Index(['userId'])
export class DeviceEntity {
  /** UUID asignado por Ovenbird IoT Cloud */
  @PrimaryColumn({ name: 'device_id', type: 'uuid' })
  deviceId!: string;

  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId!: string | null;

  @Column({ name: 'pet_id', type: 'uuid', unique: true, nullable: true })
  petId!: string | null;

  @Column({ type: 'varchar', length: 120, nullable: true })
  name!: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;

  @ManyToOne(() => UserEntity, (user) => user.devices, {
    onDelete: 'SET NULL',
    nullable: true,
  })
  @JoinColumn({ name: 'user_id' })
  user!: Relation<UserEntity | null>;

  @OneToOne(() => PetEntity, (pet) => pet.device, {
    onDelete: 'SET NULL',
    nullable: true,
  })
  @JoinColumn({ name: 'pet_id' })
  pet!: Relation<PetEntity | null>;
}
