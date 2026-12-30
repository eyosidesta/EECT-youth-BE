import { Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsBoolean, IsInt, IsNotEmpty, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateNested } from "class-validator";
import { Trim } from "../events/event.dto.js";

const LINK = /^(https?:\/\/\S+)?$/i; // empty, or a web link; never "javascript:"
const LINK_MESSAGE = { message: "Links must start with https://" };

class GuestDto {
  @IsString() @MaxLength(150) name: string;
  @IsString() @MaxLength(150) role: string;
  @Matches(LINK, LINK_MESSAGE) @MaxLength(500) photo: string;
}
class TestimonyDto {
  @IsString() @MaxLength(2000) quote: string;
  @IsString() @MaxLength(150) name: string;
}
class PhotoDto {
  @Matches(LINK, LINK_MESSAGE) @MaxLength(500) src: string;
  @IsString() @MaxLength(300) caption: string;
}
class VideoDto {
  @Matches(LINK, LINK_MESSAGE) @MaxLength(500) url: string;
  @Matches(/^([\w-]{11})?$/) youtube: string;
  @IsString() @MaxLength(200) title: string;
}

/** The whole retreat, as the dashboard saves it. */
export class SaveRetreatDto {
  @Trim() @IsString() @IsNotEmpty({ message: "Please give the retreat a title." }) @MaxLength(200) title: string;
  @IsOptional() @IsInt() @Min(1900) @Max(2200) year: number | null;
  @IsString() @MaxLength(200) theme: string;
  @IsString() @MaxLength(1000) verse: string;
  @IsString() @MaxLength(200) dates: string;
  @IsString() @MaxLength(300) location: string;
  @IsOptional() @IsInt() @Min(0) @Max(100_000) attendees: number | null;
  @IsString() @MaxLength(10_000) summary: string;
  @IsArray() @ArrayMaxSize(50) @IsString({ each: true }) @MaxLength(300, { each: true }) highlights: string[];
  @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => GuestDto) guests: GuestDto[];
  @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => TestimonyDto) testimonies: TestimonyDto[];
  @IsArray() @ArrayMaxSize(300) @ValidateNested({ each: true }) @Type(() => PhotoDto) photos: PhotoDto[];
  @IsArray() @ArrayMaxSize(50) @ValidateNested({ each: true }) @Type(() => VideoDto) videos: VideoDto[];
  @IsBoolean() published: boolean;
}
