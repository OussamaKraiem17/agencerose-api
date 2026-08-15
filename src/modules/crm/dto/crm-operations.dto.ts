import { Type } from "class-transformer";
import { PartialType } from "@nestjs/mapped-types";
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from "class-validator";
import {
  AttendanceStatus,
  AppointmentStatus,
  CommissionStatus,
  Currency,
  DealStage,
  TaskPriority,
  TaskStatus,
  TransactionType,
} from "@prisma/client";

export class ListOperationsDto {
  @Type(() => Number) @IsOptional() @IsInt() @Min(1) page = 1;
  @Type(() => Number) @IsOptional() @IsInt() @Min(1) @Max(100) limit = 50;
}

export class CreateAgencyDealDto {
  @IsUUID() propertyId!: string;
  @IsOptional() @IsUUID() leadId?: string;
  @IsOptional() @IsUUID() contactId?: string;
  @IsOptional() @IsUUID() agentId?: string;
  @IsOptional() @IsString() title?: string;
  @IsOptional() @IsEnum(DealStage) stage?: DealStage;
  @IsOptional() @IsEnum(TransactionType) transactionType?: TransactionType;
  @IsOptional() @IsNumber() @Min(0) amount?: number;
  @IsOptional() @IsEnum(Currency) currency?: Currency;
  @IsOptional() @IsNumber() @Min(0) depositPaid?: number;
  @IsOptional() @IsNumber() @Min(0) balanceDue?: number;
  @IsOptional() @IsDateString() expectedCloseAt?: string;
  @IsOptional() @IsString() priority?: string;
  @IsOptional() @IsString() notes?: string;
  @IsOptional() @IsString() commissionaire?: string;
}

export class UpdateAgencyDealDto extends PartialType(CreateAgencyDealDto) {}

export class CreateAgencyTaskDto {
  @IsString() title!: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsEnum(TaskPriority) priority?: TaskPriority;
  @IsOptional() @IsEnum(TaskStatus) status?: TaskStatus;
  @IsOptional() @IsDateString() dueAt?: string;
  @IsOptional() @IsUUID() assignedAgentId?: string;
  @IsOptional() @IsUUID() contactId?: string;
  @IsOptional() @IsUUID() leadId?: string;
  @IsOptional() @IsUUID() dealId?: string;
  @IsOptional() @IsUUID() appointmentId?: string;
  @IsOptional() @IsString() outcome?: string;
}

export class UpdateAgencyTaskDto {
  @IsOptional() @IsString() title?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsEnum(TaskPriority) priority?: TaskPriority;
  @IsOptional() @IsEnum(TaskStatus) status?: TaskStatus;
  @IsOptional() @IsDateString() dueAt?: string;
  @IsOptional() @IsUUID() assignedAgentId?: string;
  @IsOptional() @IsUUID() contactId?: string;
  @IsOptional() @IsUUID() leadId?: string;
  @IsOptional() @IsUUID() dealId?: string;
  @IsOptional() @IsUUID() appointmentId?: string;
  @IsOptional() @IsString() outcome?: string;
}

export class UpdateAgencyViewingDto {
  @IsOptional() @IsEnum(AppointmentStatus) status?: AppointmentStatus;
  @IsOptional() @IsString() feedback?: string;
  @IsOptional() @IsDateString() followUpAt?: string;
  @IsOptional() @IsUUID() agentId?: string;
  @IsOptional() @IsString() notes?: string;
}

export class CreateAgencyViewingDto {
  @IsUUID() propertyId!: string;
  @IsUUID() contactId!: string;
  @IsDateString() requestedSlot!: string;
  @IsOptional() @IsUUID() agentId?: string;
  @IsOptional() @IsString() notes?: string;
}

export class UpsertCommissionDto {
  @IsNumber() @Min(0) amount!: number;
  @IsOptional() @IsEnum(Currency) currency?: Currency;
  @IsOptional() @IsNumber() @Min(0) agencyShare?: number;
  @IsOptional() @IsNumber() @Min(0) agentShare?: number;
  @IsOptional() @IsEnum(CommissionStatus) status?: CommissionStatus;
  @IsOptional() @IsDateString() dueDate?: string;
}

export class CreateCommissionPaymentDto {
  @IsNumber() @Min(0) amount!: number;
  @IsOptional() @IsEnum(Currency) currency?: Currency;
  @IsString() method!: string;
  @IsOptional() @IsString() reference?: string;
  @IsOptional() @IsDateString() paidAt?: string;
  @IsOptional() @IsString() notes?: string;
}

export class CreateAttendanceDto {
  @IsUUID() agentId!: string;
  @IsDateString() date!: string;
  @IsOptional() @IsDateString() clockIn?: string;
  @IsOptional() @IsDateString() clockOut?: string;
  @IsOptional() @IsEnum(AttendanceStatus) status?: AttendanceStatus;
  @IsOptional() @IsBoolean() leftOffice?: boolean;
  @IsOptional() @IsString() destination?: string;
  @IsOptional() @IsInt() @Min(0) tasksDone?: number;
  @IsOptional() @IsString() notes?: string;
}
