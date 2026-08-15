import { IsEnum, IsNotEmpty } from 'class-validator';
import { ExternalRole } from '@prisma/client';

export class AddRoleDto {
  @IsNotEmpty()
  @IsEnum(ExternalRole)
  role: ExternalRole;
}
