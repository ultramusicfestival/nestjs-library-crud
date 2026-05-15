import { Not, MoreThan, MoreThanOrEqual, LessThan, LessThanOrEqual, Like, ILike, Between, In, IsNull, Raw } from 'typeorm';

import { isDottedKey, setNestedPath, splitDottedKey } from './relation-path.helper';
import { operatorBetween, operatorIn, operatorNull } from '../interface/query-operation.interface';

import type { EntityType } from '../interface';
import type { QueryFilter } from '../interface/query-operation.interface';
import type { FindOptionsWhere } from 'typeorm';

export class TypeOrmQueryBuilderHelper {
    static queryFilterToFindOptionsWhere<T extends EntityType>(filter: QueryFilter<T>, index: number): FindOptionsWhere<T> {
        const prefix = (() => {
            let num = index;
            let letters = '';
            while (num >= 0) {
                letters = String.fromCharCode(65 + (num % 26)) + letters;
                num = Math.floor(num / 26) - 1;
            }
            return letters;
        })();
        let parametersIndex = 0;
        function getParameterName() {
            return [prefix, parametersIndex++].join('');
        }
        const findOptionsWhere: Record<string, unknown> = {};
        for (const [field, operation] of Object.entries(filter)) {
            let value: unknown;
            if (operation.operator === operatorNull) {
                value = IsNull();
            }

            if ('operand' in operation) {
                const paramName = getParameterName();
                const { operator, operand } = operation;
                switch (operator) {
                    case '=':
                        value = operand;
                        break;
                    case '!=':
                        value = Not(operand);
                        break;
                    case '>':
                        value = MoreThan(operand);
                        break;
                    case '>=':
                        value = MoreThanOrEqual(operand);
                        break;
                    case '<':
                        value = LessThan(operand);
                        break;
                    case '<=':
                        value = LessThanOrEqual(operand);
                        break;
                    case 'LIKE':
                        value = Like(operand);
                        break;
                    case 'ILIKE':
                        value = ILike(operand);
                        break;
                    case '?':
                        value = Raw((alias) => `${alias} ? :${paramName}`, {
                            [paramName]: operand,
                        });
                        break;
                    case '@>':
                        value = Raw((alias) => `${alias} @> :${paramName}`, {
                            [paramName]: operand,
                        });
                        break;
                    case 'JSON_CONTAINS':
                        value = Raw((alias) => `JSON_CONTAINS (${alias}, :${paramName})`, {
                            [paramName]: operand,
                        });
                        break;
                    case operatorBetween:
                        value = Between(operand[0], operand[1]);
                        break;
                    case operatorIn:
                        value = In(operand);
                        break;
                }
            }

            if (value !== undefined && 'not' in operation && operation.not) {
                value = Not(value);
            }

            if (value === undefined) {
                continue;
            }

            if (isDottedKey(field)) {
                setNestedPath(findOptionsWhere, splitDottedKey(field), value);
            } else {
                findOptionsWhere[field] = value;
            }
        }

        return findOptionsWhere as FindOptionsWhere<T>;
    }
}
