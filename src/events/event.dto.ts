import { Transform, Type } from "class-transformer";
import { ArrayMaxSize, ArrayUnique, IsArray, IsBoolean, IsDate, IsIn, IsInt, IsNotEmpty, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateNested } from "class-validator";
import { FIELD_TYPES, type FormField } from "../db/schema.js";

export const Trim = () => Transform(({ value }) => (typeof value === "string" ? value.trim() : value));

class FormFieldDto implements FormField {
  @Matches(/^[a-z0-9][\w-]{0,63}$/i) id: string;
  @Trim() @IsString() @IsNotEmpty({ message: "Every question needs text." }) @MaxLength(300) label: string;
  @IsIn(FIELD_TYPES) type: FormField["type"];
  @IsBoolean() required: boolean;
  @IsArray() @ArrayMaxSize(100) @ArrayUnique({ message: "A question has the same choice twice." }) @IsString({ each: true }) @IsNotEmpty({ each: true }) @MaxLength(200, { each: true }) options: string[];
}

/** The whole event, as the dashboard saves it. */
export class SaveEventDto {
  @Trim() @IsString() @IsNotEmpty({ message: "Please give the event a title." }) @MaxLength(200) title: string;
  @IsString() @MaxLength(5000) description: string;
  @Type(() => Date) @IsDate({ message: "Please choose a start date and time." }) starts_at: Date;
  @IsOptional() @Type(() => Date) @IsDate() ends_at: Date | null;
  @IsString() @MaxLength(300) location: string;
  @IsIn(["all", "youth", "ya"]) audience: "all" | "youth" | "ya";
  @IsIn(["event", "retreat"]) category: "event" | "retreat";
  @IsBoolean() published: boolean;
  @IsBoolean() featured: boolean;
  @IsBoolean() registration_enabled: boolean;
  @IsOptional() @Type(() => Date) @IsDate() registration_deadline: Date | null;
  @IsOptional() @IsInt() @Min(1) @Max(100_000) capacity: number | null;
  @IsArray()
  @ArrayMaxSize(60, { message: "A form can have at most 60 questions." })
  @ArrayUnique((f: FormField) => f?.id)
  @ValidateNested({ each: true })
  @Type(() => FormFieldDto)
  form_fields: FormFieldDto[];
}
