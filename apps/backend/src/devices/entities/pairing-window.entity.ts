import {
  Column,
  Entity,
  JoinColumn,
  OneToOne,
  PrimaryColumn,
  type Relation,
} from 'typeorm';
import { UserEntity } from '../../auth/entities/user.entity.js';

/**
 * Ventana temporal de emparejamiento activa por usuario (stateless en PostgreSQL).
 * Se crea/actualiza en `POST /api/v1/pairing-codes` y se elimina al vincular en `PUT /api/v1/pets/:petId/device`.
 */
@Entity('pairing_windows')
export class PairingWindowEntity {
  @PrimaryColumn({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ name: 'started_at', type: 'timestamptz' })
  startedAt!: Date;

  @Column({ name: 'expires_at', type: 'timestamptz' })
  expiresAt!: Date;

  @OneToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: Relation<UserEntity>;
}
