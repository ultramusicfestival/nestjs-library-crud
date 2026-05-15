/* eslint-disable @typescript-eslint/naming-convention */
import { HttpStatus } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { RelationEntitiesModule } from './relation-entities.module';
import { TestHelper } from '../test.helper';

import type { INestApplication } from '@nestjs/common';
import type { TestingModule } from '@nestjs/testing';

describe('Relation Entities Deep Filter Search', () => {
    let app: INestApplication;
    let writer1Id: number;
    let writer2Id: number;
    let category1Id: number;
    let category2Id: number;
    let question1Id: number;
    let question2Id: number;
    let question3Id: number;

    beforeAll(async () => {
        const moduleFixture: TestingModule = await Test.createTestingModule({
            imports: [
                RelationEntitiesModule({
                    category: {},
                    writer: {},
                    question: { search: { relations: ['writer', 'category', 'comments'] } },
                    comment: { search: { relations: ['writer', 'question'] } },
                }),
            ],
        }).compile();
        app = moduleFixture.createNestApplication();
        await app.init();

        const post = (path: string, body: Record<string, unknown>) =>
            request(app.getHttpServer()).post(path).send(body).expect(HttpStatus.CREATED);

        const { body: w1 } = await post('/writer', { name: 'alice' });
        writer1Id = w1.id;
        const { body: w2 } = await post('/writer', { name: 'bob' });
        writer2Id = w2.id;

        const { body: c1 } = await post('/category', { name: 'Sports' });
        category1Id = c1.id;
        const { body: c2 } = await post('/category', { name: 'Music' });
        category2Id = c2.id;

        const { body: q1 } = await post('/question', {
            categoryId: category1Id,
            writerId: writer1Id,
            title: 'Q1',
            content: 'content1',
        });
        question1Id = q1.id;
        const { body: q2 } = await post('/question', {
            categoryId: category2Id,
            writerId: writer2Id,
            title: 'Q2',
            content: 'content2',
        });
        question2Id = q2.id;
        const { body: q3 } = await post('/question', {
            categoryId: category1Id,
            writerId: writer2Id,
            title: 'Q3',
            content: 'content3',
        });
        question3Id = q3.id;

        await post('/comment', { questionId: question1Id, writerId: writer2Id, message: 'comment-on-q1-by-bob' });
        await post('/comment', { questionId: question2Id, writerId: writer1Id, message: 'comment-on-q2-by-alice' });
        await post('/comment', { questionId: question3Id, writerId: writer1Id, message: 'comment-on-q3-by-alice' });
    });

    afterAll(async () => {
        await TestHelper.dropTypeOrmEntityTables();
        await app?.close();
    });

    describe('one-level relation filters', () => {
        it('matches by relation id (=)', async () => {
            const { body } = await request(app.getHttpServer())
                .post('/question/search')
                .send({ where: [{ 'writer.id': { operator: '=', operand: writer1Id } }] })
                .expect(HttpStatus.OK);
            const ids = body.data.map((row: { id: number }) => row.id).sort();
            expect(ids).toEqual([question1Id].sort());
        });

        it('matches by relation column with LIKE', async () => {
            const { body } = await request(app.getHttpServer())
                .post('/question/search')
                .send({ where: [{ 'category.name': { operator: 'LIKE', operand: '%port%' } }] })
                .expect(HttpStatus.OK);
            const ids = body.data.map((row: { id: number }) => row.id).sort();
            expect(ids).toEqual([question1Id, question3Id].sort());
        });
    });

    describe('multi-level relation filters', () => {
        it('matches across two levels of relations', async () => {
            const { body } = await request(app.getHttpServer())
                .post('/question/search')
                .send({ where: [{ 'comments.writer.name': { operator: '=', operand: 'alice' } }] })
                .expect(HttpStatus.OK);
            const ids = body.data.map((row: { id: number }) => row.id).sort();
            expect(ids).toEqual([question2Id, question3Id].sort());
        });
    });

    describe('operators on relation paths', () => {
        it('IN operator', async () => {
            const { body } = await request(app.getHttpServer())
                .post('/question/search')
                .send({ where: [{ 'writer.name': { operator: 'IN', operand: ['alice', 'bob'] } }] })
                .expect(HttpStatus.OK);
            expect(body.data.length).toBeGreaterThanOrEqual(3);
        });

        it('BETWEEN operator on relation primary key', async () => {
            const { body } = await request(app.getHttpServer())
                .post('/question/search')
                .send({
                    where: [
                        {
                            'writer.id': {
                                operator: 'BETWEEN',
                                operand: [Math.min(writer1Id, writer2Id), Math.max(writer1Id, writer2Id)],
                            },
                        },
                    ],
                })
                .expect(HttpStatus.OK);
            expect(body.data.length).toBeGreaterThanOrEqual(3);
        });

        it('IS_NULL operator on relation column', async () => {
            const { body } = await request(app.getHttpServer())
                .post('/question/search')
                .send({ where: [{ 'category.deletedAt': { operator: 'NULL' } }] })
                .expect(HttpStatus.OK);
            expect(body.data.length).toBeGreaterThanOrEqual(3);
        });

        it('not: true wraps the relation path filter', async () => {
            const { body } = await request(app.getHttpServer())
                .post('/question/search')
                .send({ where: [{ 'writer.name': { operator: '=', operand: 'alice', not: true } }] })
                .expect(HttpStatus.OK);
            const ids = body.data.map((row: { id: number }) => row.id).sort();
            expect(ids).toEqual([question2Id, question3Id].sort());
        });
    });

    describe('invalid relation paths', () => {
        it('rejects unknown root relation', async () => {
            const { body } = await request(app.getHttpServer())
                .post('/question/search')
                .send({ where: [{ 'notARelation.id': { operator: '=', operand: 1 } }] })
                .expect(HttpStatus.UNPROCESSABLE_ENTITY);
            expect(JSON.stringify(body)).toContain('notARelation');
        });

        it('rejects unknown mid-path segment', async () => {
            const { body } = await request(app.getHttpServer())
                .post('/question/search')
                .send({ where: [{ 'comments.notARelation.id': { operator: '=', operand: 1 } }] })
                .expect(HttpStatus.UNPROCESSABLE_ENTITY);
            expect(JSON.stringify(body)).toContain('notARelation');
        });

        it('rejects unknown terminal column on real relation chain', async () => {
            const { body } = await request(app.getHttpServer())
                .post('/question/search')
                .send({ where: [{ 'comments.writer.fakeCol': { operator: '=', operand: 'x' } }] })
                .expect(HttpStatus.UNPROCESSABLE_ENTITY);
            expect(JSON.stringify(body)).toContain('fakeCol');
        });

        it('rejects a path whose terminal segment is itself a relation', async () => {
            await request(app.getHttpServer())
                .post('/question/search')
                .send({ where: [{ 'comments.writer': { operator: '=', operand: 'x' } }] })
                .expect(HttpStatus.UNPROCESSABLE_ENTITY);
        });

        it('rejects prototype-pollution attempts in segments', async () => {
            for (const key of ['__proto__.polluted', 'writer.__proto__.polluted', 'writer.constructor', 'writer.prototype']) {
                await request(app.getHttpServer())
                    .post('/question/search')
                    .send({ where: [{ [key]: { operator: '=', operand: 'x' } }] })
                    .expect(HttpStatus.UNPROCESSABLE_ENTITY);
            }
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            expect(({} as any).polluted).toBeUndefined();
        });
    });
});
