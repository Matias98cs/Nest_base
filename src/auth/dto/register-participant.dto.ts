import {
  IsEmail,
  IsString,
  IsNotEmpty,
  MinLength,
  MaxLength,
  Matches,
  IsISO31661Alpha2,
} from 'class-validator';

export class RegisterParticipantDto {
  @IsEmail({}, { message: 'El email debe ser válido' })
  @IsNotEmpty({ message: 'El email es obligatorio' })
  email: string;

  @IsString()
  @MinLength(6, { message: 'La contraseña debe tener al menos 6 caracteres' })
  @MaxLength(50, { message: 'La contraseña no puede exceder 50 caracteres' })
  @Matches(/(?:(?=.*\d)|(?=.*\W+))(?![.\n])(?=.*[A-Z])(?=.*[a-z]).*$/, {
    message: 'La contraseña debe tener mayúscula, minúscula y un número',
  })
  password: string;

  @IsString()
  @IsNotEmpty({ message: 'El nombre completo es obligatorio' })
  @MinLength(2, { message: 'El nombre debe tener al menos 2 caracteres' })
  @MaxLength(100)
  fullName: string;

  @IsString()
  @IsNotEmpty({ message: 'El país de nacimiento es obligatorio' })
  @IsISO31661Alpha2({
    message:
      'El país de nacimiento debe ser un código ISO válido (ej: CL, AR, MX)',
  })
  birthCountry: string;

  @IsString()
  @IsNotEmpty({ message: 'El país de residencia es obligatorio' })
  @IsISO31661Alpha2({
    message:
      'El país de residencia debe ser un código ISO válido (ej: CL, AR, MX)',
  })
  residenceCountry: string;
}
