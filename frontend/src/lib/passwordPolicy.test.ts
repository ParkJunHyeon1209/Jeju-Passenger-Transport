import { expect, it } from 'vitest'
import { passwordProblems } from './passwordPolicy'

const EMAIL = 'admin.a@example.com'

it('어긴 규칙을 모두 돌려준다', () => {
  expect(passwordProblems('1111', EMAIL)).toEqual([
    '비밀번호는 8자 이상이어야 합니다.',
    '숫자만으로는 쓸 수 없습니다. 글자를 섞어 주세요.',
    '서로 다른 글자를 4개 이상 써 주세요.',
  ])
  expect(passwordProblems('my-ADMIN.A-1', EMAIL)).toEqual(['이메일 아이디가 들어간 비밀번호는 쓸 수 없습니다.'])
  // 한글은 글자마다 3바이트
  expect(passwordProblems('가나다라마'.repeat(5), EMAIL)).toEqual([
    '비밀번호가 너무 깁니다. 영문·숫자 기준 72자까지 쓸 수 있습니다.',
  ])
})

it('규칙에 맞으면 비어 있다. 4자 미만인 이메일 아이디는 들어가도 됨', () => {
  expect(passwordProblems('new-garage-7', EMAIL)).toEqual([])
  expect(passwordProblems('kim-garage-7', 'kim@example.com')).toEqual([])
})
