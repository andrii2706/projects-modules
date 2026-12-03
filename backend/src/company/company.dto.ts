import { IsIn } from 'class-validator';
import { INDUSTRIES } from '../projects/industry.constants.js';

export class UpdateCompanyDto {
  @IsIn(INDUSTRIES, { message: 'Оберіть, як працює компанія' })
  industry: string;
}
